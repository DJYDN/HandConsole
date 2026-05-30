use crate::frame::{ImuData, QualityFlags, SensorFrame, SourceType};
use crate::session::RECORDER;
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum WaveformMode {
    Sine,
    Triangle,
    Step,
    Noise,
    Sawtooth,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SimulatorConfig {
    pub channel_count: usize,
    pub sample_rate_hz: u32,
    pub mode: WaveformMode,
    pub noise_level: f32,
    pub inject_faults: bool,
    pub imu_enabled: bool,
}

impl Default for SimulatorConfig {
    fn default() -> Self {
        Self {
            channel_count: 5,
            sample_rate_hz: 50,
            mode: WaveformMode::Sine,
            noise_level: 0.05,
            inject_faults: false,
            imu_enabled: true,
        }
    }
}

struct SimState {
    running: AtomicBool,
    config: Mutex<SimulatorConfig>,
    frame_count: Mutex<u64>,
    start_time: Mutex<f64>,
}

pub struct Simulator {
    state: Arc<SimState>,
}

impl Simulator {
    pub fn new() -> Self {
        Self {
            state: Arc::new(SimState {
                running: AtomicBool::new(false),
                config: Mutex::new(SimulatorConfig::default()),
                frame_count: Mutex::new(0),
                start_time: Mutex::new(0.0),
            }),
        }
    }

    pub fn start(&self, app_handle: AppHandle, config: Option<SimulatorConfig>) {
        if self.state.running.load(Ordering::SeqCst) {
            tracing::warn!("Simulator already running");
            return;
        }

        if let Some(cfg) = config {
            *self.state.config.lock().unwrap() = cfg;
        }

        let cfg = self.state.config.lock().unwrap().clone();
        *self.state.frame_count.lock().unwrap() = 0;
        self.state.running.store(true, Ordering::SeqCst);

        let state = self.state.clone();
        let period_ms = (1000.0 / cfg.sample_rate_hz as f64) as u64;

        // Emit connection status
        app_handle
            .emit(
                "connection/status_changed",
                serde_json::json!({
                    "status": "connected",
                    "connection_type": "simulator",
                    "id": "sim_01",
                    "port_name": "Virtual Sensor Device"
                }),
            )
            .ok();

        tracing::info!(
            "Simulator started: {} channels @ {}Hz, mode={:?}",
            cfg.channel_count,
            cfg.sample_rate_hz,
            cfg.mode
        );

        tokio::spawn(async move {
            let start = tokio::time::Instant::now();
            *state.start_time.lock().unwrap() = 0.0;

            while state.running.load(Ordering::SeqCst) {
                let elapsed = start.elapsed().as_secs_f64();
                *state.start_time.lock().unwrap() = elapsed;

                let frame = generate_frame(&state, elapsed);

                let current_count = {
                    let mut count = state.frame_count.lock().unwrap();
                    *count += 1;
                    *count
                };

                app_handle
                    .emit("stream/frame", &frame)
                    .ok();
                RECORDER.record_frame(&frame);

                // Emit stats every 10 frames
                if current_count % 10 == 0 {
                    app_handle
                        .emit(
                            "stream/stats",
                            serde_json::json!({
                                "sample_rate": cfg.sample_rate_hz,
                                "frame_count": current_count,
                                "dropped": 0u32
                            }),
                        )
                        .ok();
                }

                sleep(Duration::from_millis(period_ms)).await;
            }

            app_handle
                .emit(
                    "connection/status_changed",
                    serde_json::json!({
                        "status": "idle",
                        "connection_type": "simulator",
                        "id": "sim_01"
                    }),
                )
                .ok();
        });
    }

    pub fn stop(&self) {
        self.state.running.store(false, Ordering::SeqCst);
        tracing::info!("Simulator stopped");
    }

    pub fn is_running(&self) -> bool {
        self.state.running.load(Ordering::SeqCst)
    }

    pub fn set_config(&self, config: SimulatorConfig) {
        *self.state.config.lock().unwrap() = config;
    }

    pub fn get_config(&self) -> SimulatorConfig {
        self.state.config.lock().unwrap().clone()
    }
}

fn generate_frame(state: &SimState, elapsed: f64) -> SensorFrame {
    let cfg = state.config.lock().unwrap().clone();
    let frame_id = *state.frame_count.lock().unwrap();
    let mut rng = rand::thread_rng();

    let channel_count = cfg.channel_count;
    let mut raw = Vec::with_capacity(channel_count);

    for i in 0..channel_count {
        let phase = (i as f64) * 0.7;
        let base = match cfg.mode {
            WaveformMode::Sine => {
                let angle = 2.0 * std::f64::consts::PI * 0.5 * elapsed + phase;
                (angle.sin() * 0.5 + 0.5) as f32
            }
            WaveformMode::Triangle => {
                let t = ((elapsed * 0.3 + phase / std::f64::consts::PI) % 1.0) as f32;
                if t < 0.5 {
                    2.0 * t
                } else {
                    2.0 * (1.0 - t)
                }
            }
            WaveformMode::Sawtooth => {
                ((elapsed * 0.4 + phase / std::f64::consts::PI) % 1.0) as f32
            }
            WaveformMode::Step => {
                let t = (elapsed * 0.2) as u64;
                if (t / (i as u64 + 1)) % 2 == 0 {
                    0.2
                } else {
                    0.8
                }
            }
            WaveformMode::Noise => rng.gen::<f32>(),
        };

        let noise = if cfg.noise_level > 0.0 {
            (rng.gen::<f32>() - 0.5) * 2.0 * cfg.noise_level
        } else {
            0.0
        };

        let value = (base + noise).clamp(0.0, 1.0);

        let scaled = if cfg.inject_faults && rng.gen::<f32>() < 0.001 {
            f32::NAN
        } else {
            value * 1023.0
        };

        raw.push(scaled);
    }

    let filtered = raw.iter().map(|v| if v.is_nan() { 0.0 } else { *v }).collect();

    let imu = if cfg.imu_enabled {
        ImuData {
            roll: (elapsed as f32 * 0.3).sin() * 15.0,
            pitch: (elapsed as f32 * 0.2).cos() * 10.0,
            yaw: (elapsed as f32 * 0.15).sin() * 5.0,
        }
    } else {
        ImuData::default()
    };

    let ts = (elapsed * 1000.0) as u64;

    SensorFrame {
        timestamp_ms: ts,
        frame_id,
        source_type: SourceType::Simulator,
        connection_id: "sim_01".into(),
        raw_channels: raw,
        filtered_channels: filtered,
        imu,
        derived: Default::default(),
        quality: QualityFlags::default(),
    }
}
