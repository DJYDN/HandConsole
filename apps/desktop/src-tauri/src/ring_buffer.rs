use crate::frame::SensorFrame;
use std::sync::Mutex;

pub struct RingBuffer {
    buffer: Mutex<Vec<SensorFrame>>,
    capacity: usize,
    write_index: usize,
    total_written: u64,
    dropped: u64,
}

impl RingBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            buffer: Mutex::new(Vec::with_capacity(capacity)),
            capacity,
            write_index: 0,
            total_written: 0,
            dropped: 0,
        }
    }

    pub fn push(&mut self, frame: SensorFrame) {
        self.total_written += 1;
        let mut buf = self.buffer.lock().unwrap();
        if buf.len() < self.capacity {
            buf.push(frame);
        } else {
            buf[self.write_index] = frame;
            self.write_index = (self.write_index + 1) % self.capacity;
        }
    }

    pub fn push_batch(&mut self, frames: Vec<SensorFrame>) {
        for frame in frames {
            self.push(frame);
        }
    }

    pub fn latest(&self) -> Option<SensorFrame> {
        let buf = self.buffer.lock().unwrap();
        if buf.is_empty() {
            return None;
        }
        if buf.len() < self.capacity {
            buf.last().cloned()
        } else if self.write_index == 0 {
            buf.last().cloned()
        } else {
            buf.get(self.write_index - 1).cloned()
        }
    }

    pub fn recent(&self, count: usize) -> Vec<SensorFrame> {
        let buf = self.buffer.lock().unwrap();
        if buf.is_empty() {
            return vec![];
        }
        let len = buf.len();
        let take = count.min(len);
        if len < self.capacity {
            buf[len - take..].to_vec()
        } else {
            let mut result = Vec::with_capacity(take);
            for i in 0..take {
                let idx = (self.write_index + len - take + i) % len;
                result.push(buf[idx].clone());
            }
            result
        }
    }

    pub fn len(&self) -> usize {
        self.buffer.lock().unwrap().len()
    }

    pub fn total_frames(&self) -> u64 {
        self.total_written
    }

    pub fn dropped_frames(&self) -> u64 {
        self.dropped
    }

    pub fn set_dropped(&mut self, count: u64) {
        self.dropped = count;
    }

    pub fn increment_dropped(&mut self) {
        self.dropped += 1;
    }

    pub fn clear(&mut self) {
        let mut buf = self.buffer.lock().unwrap();
        buf.clear();
        self.write_index = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::frame::SourceType;

    fn make_frame(id: u64) -> SensorFrame {
        SensorFrame::new("test", SourceType::Simulator, id, 5)
    }

    #[test]
    fn test_push_and_latest() {
        let mut rb = RingBuffer::new(100);
        rb.push(make_frame(1));
        rb.push(make_frame(2));
        assert_eq!(rb.latest().unwrap().frame_id, 2);
    }

    #[test]
    fn test_wraparound() {
        let mut rb = RingBuffer::new(3);
        rb.push(make_frame(1));
        rb.push(make_frame(2));
        rb.push(make_frame(3));
        rb.push(make_frame(4));
        assert_eq!(rb.len(), 3);
        let recent = rb.recent(3);
        assert_eq!(recent[0].frame_id, 2);
        assert_eq!(recent[2].frame_id, 4);
    }
}
