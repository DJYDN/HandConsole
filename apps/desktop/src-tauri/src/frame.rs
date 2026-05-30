use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum SourceType {
    Serial,
    Ble,
    Simulator,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct ImuData {
    pub roll: f32,
    pub pitch: f32,
    pub yaw: f32,
}

impl Default for ImuData {
    fn default() -> Self {
        Self {
            roll: 0.0,
            pitch: 0.0,
            yaw: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DerivedData {
    pub finger_angles: Vec<f32>,
    pub wrist_orientation: [f32; 3],
}

impl Default for DerivedData {
    fn default() -> Self {
        Self {
            finger_angles: vec![0.0; 5],
            wrist_orientation: [0.0, 0.0, 0.0],
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct QualityFlags {
    pub dropped: bool,
    pub parse_ok: bool,
    pub signal_ok: bool,
}

impl Default for QualityFlags {
    fn default() -> Self {
        Self {
            dropped: false,
            parse_ok: true,
            signal_ok: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SensorFrame {
    pub timestamp_ms: u64,
    pub frame_id: u64,
    pub source_type: SourceType,
    pub connection_id: String,
    pub raw_channels: Vec<f32>,
    pub filtered_channels: Vec<f32>,
    pub imu: ImuData,
    pub derived: DerivedData,
    pub quality: QualityFlags,
}

impl SensorFrame {
    pub fn new(connection_id: &str, source_type: SourceType, frame_id: u64, channel_count: usize) -> Self {
        Self {
            timestamp_ms: chrono_now_ms(),
            frame_id,
            source_type,
            connection_id: connection_id.into(),
            raw_channels: vec![0.0; channel_count],
            filtered_channels: vec![0.0; channel_count],
            imu: ImuData::default(),
            derived: DerivedData {
                finger_angles: vec![0.0; 5],
                wrist_orientation: [0.0, 0.0, 0.0],
            },
            quality: QualityFlags::default(),
        }
    }
}

fn chrono_now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
