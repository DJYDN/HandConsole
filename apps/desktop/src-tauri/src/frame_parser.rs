use crate::frame::{ImuData, QualityFlags, SensorFrame, SourceType};

/// Text-protocol frame parser per TDS 7.2.
///
/// Accepts line-delimited `key=value` frames terminated by `end`.
/// Unknown keys are silently ignored. Missing fields get defaults.
pub struct FrameParser {
    partial: String,
    pending_lines: Vec<String>,
    frame_id_counter: u64,
}

impl FrameParser {
    pub fn new() -> Self {
        Self {
            partial: String::new(),
            pending_lines: Vec::new(),
            frame_id_counter: 0,
        }
    }

    /// Feed raw bytes from the serial port. Returns all complete frames parsed.
    pub fn feed(&mut self, data: &[u8], connection_id: &str) -> Vec<SensorFrame> {
        let text = match std::str::from_utf8(data) {
            Ok(s) => s,
            Err(_) => return vec![],
        };

        self.partial.push_str(text);
        let mut frames = Vec::new();

        while let Some(pos) = self.partial.find('\n') {
            let line = self.partial[..pos].trim().to_string();
            self.partial = self.partial[pos + 1..].to_string();

            if line == "end" {
                if let Some(frame) = self.build_frame(connection_id) {
                    frames.push(frame);
                }
            } else if !line.is_empty() {
                self.pending_lines.push(line);
            }
        }

        frames
    }

    fn build_frame(&mut self, connection_id: &str) -> Option<SensorFrame> {
        if self.pending_lines.is_empty() {
            return None;
        }

        let mut map = std::collections::HashMap::new();
        for line in self.pending_lines.drain(..) {
            if let Some((k, v)) = line.split_once('=') {
                map.insert(k.trim().to_string(), v.trim().to_string());
            }
        }

        self.frame_id_counter += 1;
        let frame_id = map
            .get("frame_id")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or(self.frame_id_counter);

        let timestamp_ms = map
            .get("ts")
            .and_then(|v| v.parse::<u64>().ok())
            .unwrap_or_else(|| {
                std::time::SystemTime::now()
                    .duration_since(std::time::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_millis() as u64
            });

        let mut raw_channels = Vec::new();
        for i in 1..=16 {
            let key = format!("ch{}", i);
            if let Some(v) = map.get(&key) {
                if let Ok(val) = v.parse::<f32>() {
                    raw_channels.push(val);
                } else {
                    break;
                }
            } else if i <= 5 {
                raw_channels.push(0.0);
            } else {
                break;
            }
        }

        let mut parse_ok = true;
        for i in 1..=5 {
            let key = format!("ch{}", i);
            if map.contains_key(&key) && map[&key].parse::<f32>().is_err() {
                parse_ok = false;
            }
        }

        let imu = ImuData {
            roll: map
                .get("imu_roll")
                .and_then(|v| v.parse::<f32>().ok())
                .unwrap_or(0.0),
            pitch: map
                .get("imu_pitch")
                .and_then(|v| v.parse::<f32>().ok())
                .unwrap_or(0.0),
            yaw: map
                .get("imu_yaw")
                .and_then(|v| v.parse::<f32>().ok())
                .unwrap_or(0.0),
        };

        let channel_count = raw_channels.len().max(5);
        while raw_channels.len() < channel_count {
            raw_channels.push(0.0);
        }

        Some(SensorFrame {
            timestamp_ms,
            frame_id,
            source_type: SourceType::Serial,
            connection_id: connection_id.to_string(),
            raw_channels: raw_channels.clone(),
            filtered_channels: raw_channels,
            imu,
            derived: Default::default(),
            quality: QualityFlags {
                dropped: false,
                parse_ok,
                signal_ok: true,
            },
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn feed_str(parser: &mut FrameParser, s: &str) -> Vec<SensorFrame> {
        parser.feed(s.as_bytes(), "test_conn")
    }

    #[test]
    fn test_complete_frame() {
        let mut p = FrameParser::new();
        let input = "frame_id=42\nts=1000\nch1=512.0\nch2=300.0\nch3=100.0\nch4=800.0\nch5=450.0\nimu_roll=1.2\nimu_pitch=-0.5\nimu_yaw=0.3\nend\n";
        let frames = feed_str(&mut p, input);
        assert_eq!(frames.len(), 1);
        let f = &frames[0];
        assert_eq!(f.frame_id, 42);
        assert_eq!(f.timestamp_ms, 1000);
        assert_eq!(f.raw_channels[0], 512.0);
        assert_eq!(f.imu.roll, 1.2);
        assert!(f.quality.parse_ok);
    }

    #[test]
    fn test_missing_channels_default() {
        let mut p = FrameParser::new();
        let input = "frame_id=1\nts=500\nend\n";
        let frames = feed_str(&mut p, input);
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].raw_channels.len(), 5);
        assert!(frames[0].raw_channels.iter().all(|&v| v == 0.0));
    }

    #[test]
    fn test_split_across_fragments() {
        let mut p = FrameParser::new();
        let frames1 = feed_str(&mut p, "frame_id=1\nch1=100.0\n");
        assert_eq!(frames1.len(), 0);
        let frames2 = feed_str(&mut p, "ch2=200.0\nend\n");
        assert_eq!(frames2.len(), 1);
        assert_eq!(frames2[0].raw_channels[0], 100.0);
        assert_eq!(frames2[0].raw_channels[1], 200.0);
    }

    #[test]
    fn test_unknown_keys_ignored() {
        let mut p = FrameParser::new();
        let input = "frame_id=2\nunknown_key=999\nch1=50.0\nend\n";
        let frames = feed_str(&mut p, input);
        assert_eq!(frames.len(), 1);
        assert_eq!(frames[0].raw_channels[0], 50.0);
    }

    #[test]
    fn test_invalid_channel_sets_parse_flag() {
        let mut p = FrameParser::new();
        let input = "frame_id=3\nch1=abc\nch2=100.0\nend\n";
        let frames = feed_str(&mut p, input);
        assert_eq!(frames.len(), 1);
        assert!(!frames[0].quality.parse_ok);
    }

    #[test]
    fn test_multiple_frames_in_one_feed() {
        let mut p = FrameParser::new();
        let input = "frame_id=1\nch1=100.0\nend\nframe_id=2\nch1=200.0\nend\n";
        let frames = feed_str(&mut p, input);
        assert_eq!(frames.len(), 2);
        assert_eq!(frames[0].frame_id, 1);
        assert_eq!(frames[1].frame_id, 2);
    }

    #[test]
    fn test_empty_feed() {
        let mut p = FrameParser::new();
        let frames = feed_str(&mut p, "");
        assert_eq!(frames.len(), 0);
    }
}
