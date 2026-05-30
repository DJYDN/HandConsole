use crate::frame::SensorFrame;
use serde::{Deserialize, Serialize};
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::{LazyLock, Mutex};
use tauri::Emitter;
use tokio::sync::oneshot;

// ---- Session Metadata ----

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionMeta {
    pub session_id: String,
    pub name: String,
    pub start_time: u64,
    pub end_time: Option<u64>,
    pub frame_count: u64,
    pub source_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionIndex {
    pub sessions: Vec<SessionMeta>,
}

// ---- Session Directory ----

fn sessions_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .ok()
            .map(|p| PathBuf::from(p).join("HandConsole").join("sessions"))
            .unwrap_or_else(|| PathBuf::from(".").join("sessions"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::data_dir()
            .map(|p| p.join("HandConsole").join("sessions"))
            .unwrap_or_else(|| PathBuf::from(".").join("sessions"))
    }
}

fn index_path() -> PathBuf {
    sessions_dir().join("index.json")
}

fn load_index() -> SessionIndex {
    let path = index_path();
    fs::read_to_string(&path)
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or(SessionIndex { sessions: vec![] })
}

fn save_index(index: &SessionIndex) {
    fs::create_dir_all(sessions_dir()).ok();
    if let Ok(json) = serde_json::to_string_pretty(index) {
        fs::write(index_path(), json).ok();
    }
}

// ---- Global Recorder Instance ----
pub static RECORDER: LazyLock<SessionRecorder> = LazyLock::new(|| {
    SessionRecorder::new()
});

pub static PLAYBACK_STOPPER: LazyLock<Mutex<Option<oneshot::Sender<()>>>> =
    LazyLock::new(|| Mutex::new(None));

// ---- Session Recorder ----

pub struct SessionRecorder {
    active: Mutex<bool>,
    file: Mutex<Option<std::fs::File>>,
    session_id: Mutex<Option<String>>,
    frame_count: Mutex<u64>,
    start_time: Mutex<u64>,
}

impl SessionRecorder {
    pub fn new() -> Self {
        Self {
            active: Mutex::new(false),
            file: Mutex::new(None),
            session_id: Mutex::new(None),
            frame_count: Mutex::new(0),
            start_time: Mutex::new(0),
        }
    }

    pub fn record_frame(&self, frame: &SensorFrame) {
        if !*self.active.lock().unwrap() {
            return;
        }
        if let Some(ref file) = *self.file.lock().unwrap() {
            let mut file = file.try_clone().unwrap();
            let line = serde_json::to_string(frame).unwrap_or_default();
            writeln!(file, "{}", line).ok();
        }
        *self.frame_count.lock().unwrap() += 1;
    }
}

// ---- Tauri Commands ----

#[tauri::command]
pub fn start_recording(name: Option<String>) -> Result<String, String> {
    let recorder = &*RECORDER;

    let mut active = recorder.active.lock().unwrap();
    if *active {
        return Err("Recording already in progress".into());
    }

    let session_name = name.unwrap_or_else(|| "unnamed".to_string());
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let ts = now.as_secs();

    let session_id = format!("{}_{}", ts, session_name.replace(' ', "_"));
    let session_dir = sessions_dir().join(&session_id);
    fs::create_dir_all(&session_dir).map_err(|e| format!("Cannot create session dir: {}", e))?;

    let frame_path = session_dir.join("frames.jsonl");
    let file = fs::File::create(&frame_path).map_err(|e| format!("Cannot create frame file: {}", e))?;

    *recorder.file.lock().unwrap() = Some(file);
    *recorder.session_id.lock().unwrap() = Some(session_id.clone());
    *recorder.frame_count.lock().unwrap() = 0;
    *recorder.start_time.lock().unwrap() = ts;
    *active = true;

    tracing::info!("Recording started: {}", session_id);
    Ok(session_id)
}

#[tauri::command]
pub fn stop_recording() -> Result<String, String> {
    let recorder = &*RECORDER;

    let mut active = recorder.active.lock().unwrap();
    if !*active {
        return Err("No recording in progress".into());
    }

    let frame_count = *recorder.frame_count.lock().unwrap();
    let session_id = recorder.session_id.lock().unwrap().take().unwrap_or_default();
    let start_time = *recorder.start_time.lock().unwrap();
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let end_time = now.as_secs();

    // Close the file
    *recorder.file.lock().unwrap() = None;
    *active = false;

    // Save metadata
    let session_dir = sessions_dir().join(&session_id);
    let meta = SessionMeta {
        session_id: session_id.clone(),
        name: session_id.clone(),
        start_time,
        end_time: Some(end_time),
        frame_count,
        source_type: "serial".to_string(),
    };

    let meta_path = session_dir.join("metadata.json");
    if let Ok(json) = serde_json::to_string_pretty(&meta) {
        fs::write(&meta_path, json).ok();
    }

    // Update index
    let mut index = load_index();
    index.sessions.push(meta);
    save_index(&index);

    tracing::info!("Recording stopped: {} frames recorded", frame_count);
    Ok(session_id)
}

#[tauri::command]
pub fn list_sessions() -> Result<String, String> {
    let index = load_index();
    serde_json::to_string(&index.sessions).map_err(|e| e.to_string())
}

fn safe_session_path(session_id: &str) -> Result<PathBuf, String> {
    let base = sessions_dir();
    let candidate = base.join(session_id);
    let canonical = candidate
        .canonicalize()
        .map_err(|_| format!("Session '{}' not found", session_id))?;
    let base_canonical = base
        .canonicalize()
        .map_err(|_| "Sessions directory unavailable".to_string())?;
    if canonical.starts_with(&base_canonical) {
        Ok(canonical)
    } else {
        Err("Path traversal detected".to_string())
    }
}

#[tauri::command]
pub fn delete_session(session_id: String) -> Result<(), String> {
    let session_dir = safe_session_path(&session_id)?;
    if session_dir.exists() {
        fs::remove_dir_all(&session_dir).map_err(|e| format!("Cannot delete session: {}", e))?;
    }

    let mut index = load_index();
    index.sessions.retain(|s| s.session_id != session_id);
    save_index(&index);
    Ok(())
}

#[tauri::command]
pub fn start_playback(
    app_handle: tauri::AppHandle,
    session_id: String,
    speed: Option<f64>,
) -> Result<(), String> {
    stop_playback_internal();

    let session_dir = safe_session_path(&session_id)?;
    let frame_path = session_dir.join("frames.jsonl");

    let content = fs::read_to_string(&frame_path)
        .map_err(|e| format!("Cannot read session frames: {}", e))?;

    let speed = speed.unwrap_or(1.0).max(0.1).min(10.0);
    let frames: Vec<SensorFrame> = content
        .lines()
        .filter_map(|line| serde_json::from_str::<SensorFrame>(line).ok())
        .collect();

    if frames.is_empty() {
        return Err("No frames in session".into());
    }

    let total = frames.len();
    tracing::info!("Playback started: {} frames at {}x speed", total, speed);

    let (stop_tx, mut stop_rx) = oneshot::channel::<()>();
    *PLAYBACK_STOPPER.lock().unwrap() = Some(stop_tx);

    app_handle
        .emit("playback/status", serde_json::json!({"status": "playing"}))
        .ok();

    tokio::spawn(async move {
        let mut last_ts = frames[0].timestamp_ms;
        let mut stopped_early = false;

        for frame in &frames {
            // Calculate delay based on timestamps and speed
            let delay = if frame.timestamp_ms > last_ts {
                ((frame.timestamp_ms - last_ts) as f64 / speed) as u64
            } else {
                20
            }
            .max(5)
            .min(1000);

            tokio::select! {
                _ = tokio::time::sleep(tokio::time::Duration::from_millis(delay)) => {}
                _ = &mut stop_rx => {
                    stopped_early = true;
                    break;
                }
            }

            app_handle
                .emit("playback/frame", frame)
                .ok();

            last_ts = frame.timestamp_ms;
        }

        if !stopped_early {
            let _ = stop_rx.try_recv();
        }

        PLAYBACK_STOPPER.lock().unwrap().take();

        app_handle
            .emit("playback/status", serde_json::json!({"status": "stopped"}))
            .ok();

        if stopped_early {
            tracing::info!("Playback stopped early");
        } else {
            tracing::info!("Playback of {} frames completed", total);
        }
    });

    Ok(())
}

#[tauri::command]
pub fn stop_playback() -> Result<(), String> {
    stop_playback_internal();
    Ok(())
}

#[tauri::command]
pub fn get_session_frames(session_id: String) -> Result<String, String> {
    let session_dir = safe_session_path(&session_id)?;
    let frame_path = session_dir.join("frames.jsonl");

    let content = fs::read_to_string(&frame_path)
        .map_err(|e| format!("Cannot read session frames: {}", e))?;

    let frames: Vec<SensorFrame> = content
        .lines()
        .filter_map(|line| serde_json::from_str::<SensorFrame>(line).ok())
        .collect();

    serde_json::to_string(&frames).map_err(|e| e.to_string())
}

fn stop_playback_internal() {
    if let Some(tx) = PLAYBACK_STOPPER.lock().unwrap().take() {
        let _ = tx.send(());
    }
}
