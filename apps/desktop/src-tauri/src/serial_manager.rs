use crate::config::SerialProfile;
use crate::connection_state::{ConnectionState, ConnectionStatus, ConnectionType};
use crate::frame_parser::FrameParser;
use crate::ring_buffer::RingBuffer;
use crate::session::RECORDER;
use serde::{Deserialize, Serialize};
use std::io::{Read, Write};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::time::{sleep, Duration};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialPortInfo {
    pub name: String,
    pub description: String,
    pub vid: u16,
    pub pid: u16,
    pub available: bool,
    pub is_bluetooth: bool,
}

struct SerialInner {
    port: Mutex<Option<Box<dyn serialport::SerialPort>>>,
    running: AtomicBool,
    rx_bytes: AtomicU64,
    tx_bytes: AtomicU64,
    app_handle: Mutex<Option<AppHandle>>,
    frame_buffer: Arc<Mutex<RingBuffer>>,
    profile: Mutex<Option<SerialProfile>>,
}

pub struct SerialManager {
    pub state: Mutex<ConnectionState>,
    inner: Arc<SerialInner>,
}

impl SerialManager {
    pub fn new() -> Self {
        Self {
            state: Mutex::new(ConnectionState::new(ConnectionType::Serial, 5)),
            inner: Arc::new(SerialInner {
                port: Mutex::new(None),
                running: AtomicBool::new(false),
                rx_bytes: AtomicU64::new(0),
                tx_bytes: AtomicU64::new(0),
                app_handle: Mutex::new(None),
                frame_buffer: Arc::new(Mutex::new(RingBuffer::new(10000))),
                profile: Mutex::new(None),
            }),
        }
    }

    pub fn scan_ports(&self) -> Vec<SerialPortInfo> {
        let mut state = self.state.lock().unwrap();
        state.status = ConnectionStatus::Scanning;

        let ports = serialport::available_ports().unwrap_or_default();
        let bt_comports = bluetooth_comports();

        let result: Vec<SerialPortInfo> = ports
            .into_iter()
            .map(|p| {
                let (vid, pid, is_bt) = match &p.port_type {
                    serialport::SerialPortType::UsbPort(info) => {
                        // Check USB product/manufacturer for Bluetooth keywords
                        let bt_name = info
                            .product
                            .as_ref()
                            .map(|s| s.to_lowercase().contains("bluetooth"))
                            .unwrap_or(false);
                        let bt_manu = info
                            .manufacturer
                            .as_ref()
                            .map(|s| s.to_lowercase().contains("bluetooth"))
                            .unwrap_or(false);
                        (info.vid, info.pid, bt_name || bt_manu)
                    }
                    _ => (0, 0, false),
                };
                // Also check against registry-identified Bluetooth COM ports
                let is_bluetooth = is_bt || bt_comports.contains(&p.port_name);
                let desc = match &p.port_type {
                    serialport::SerialPortType::UsbPort(info) => {
                        let product = info.product.as_deref().unwrap_or("Unknown");
                        let mfr = info.manufacturer.as_deref().unwrap_or("");
                        format!("{} ({})", product, mfr)
                    }
                    _ => {
                        if is_bluetooth {
                            "Bluetooth SPP".to_string()
                        } else {
                            format!("{:?}", p.port_type)
                        }
                    }
                };
                SerialPortInfo {
                    name: p.port_name,
                    description: desc,
                    vid,
                    pid,
                    available: true,
                    is_bluetooth,
                }
            })
            .collect();

        state.status = ConnectionStatus::Idle;
        tracing::info!("Found {} serial ports ({} Bluetooth)", result.len(), result.iter().filter(|p| p.is_bluetooth).count());
        result
    }

    pub fn open(&self, app_handle: AppHandle, profile: &SerialProfile) -> Result<(), String> {
        let mut state = self.state.lock().unwrap();
        state.status = ConnectionStatus::Connecting;

        match serialport::new(&profile.port, profile.baud_rate)
            .data_bits(parse_data_bits(profile.data_bits))
            .parity(parse_parity(&profile.parity))
            .stop_bits(parse_stop_bits(profile.stop_bits))
            .flow_control(parse_flow_control(&profile.flow_control))
            .timeout(std::time::Duration::from_millis(10))
            .open()
        {
            Ok(mut port) => {
                let id = format!("serial_{}", profile.port);
                let port_name = profile.port.clone();
                state.set_connected(&id, &port_name);
                tracing::info!("Serial port {} opened", port_name);

                // Store port, app_handle, and start read task
                let inner = self.inner.clone();

                // Assert DTR + RTS (many virtual port drivers need both for data to flow)
                port.write_data_terminal_ready(true).ok();
                port.write_request_to_send(true).ok();

                // Let signals settle before starting I/O
                std::thread::sleep(std::time::Duration::from_millis(50));

                *inner.port.lock().unwrap() = Some(port);
                *inner.app_handle.lock().unwrap() = Some(app_handle.clone());
                *inner.profile.lock().unwrap() = Some(profile.clone());
                inner.running.store(true, Ordering::SeqCst);

                // Emit connection status so the frontend updates
                app_handle
                    .emit(
                        "connection/status_changed",
                        serde_json::json!({
                            "status": "connected",
                            "connection_type": "serial",
                            "id": id,
                            "port_name": port_name,
                        }),
                    )
                    .ok();

                tokio::spawn(async move {
                    let mut buf = vec![0u8; 256];
                    let mut parser = FrameParser::new();
                    let conn_id = format!("serial_{}", port_name);

                    while inner.running.load(Ordering::SeqCst) {
                        let mut read_result: Option<usize> = None;
                        let mut error_msg: Option<String> = None;

                        {
                            let mut port_guard = inner.port.lock().unwrap();
                            if let Some(ref mut p) = *port_guard {
                                match p.read(&mut buf) {
                                    Ok(n) => read_result = Some(n),
                                    Err(e) if e.kind() == std::io::ErrorKind::TimedOut => {
                                        // Timeout is normal — just continue
                                    }
                                    Err(e) => {
                                        error_msg = Some(format!("Serial read error: {}", e));
                                    }
                                }
                            } else {
                                error_msg = Some("Port closed".into());
                            }
                        }

                        if let Some(err) = error_msg {
                            tracing::warn!("{}", err);

                            // Emit error status
                            app_handle
                                .emit(
                                    "connection/status_changed",
                                    serde_json::json!({
                                        "status": "error",
                                        "connection_type": "serial",
                                        "error_message": err,
                                    }),
                                )
                                .ok();

                            // Auto-reconnect loop
                            let max_attempts = 5;
                            let delay_ms = 2000;
                            let mut attempt = 0;
                            loop {
                                if !inner.running.load(Ordering::SeqCst) {
                                    break;
                                }
                                attempt += 1;
                                if attempt > max_attempts {
                                    app_handle
                                        .emit(
                                            "connection/status_changed",
                                            serde_json::json!({
                                                "status": "error",
                                                "connection_type": "serial",
                                                "error_message": format!(
                                                    "Max reconnect attempts ({}) reached",
                                                    max_attempts
                                                ),
                                                "reconnect_attempts": attempt - 1,
                                                "max_reconnect_attempts": max_attempts,
                                            }),
                                        )
                                        .ok();
                                    break;
                                }

                                app_handle
                                    .emit(
                                        "connection/status_changed",
                                        serde_json::json!({
                                            "status": "reconnecting",
                                            "connection_type": "serial",
                                            "reconnect_attempts": attempt,
                                            "max_reconnect_attempts": max_attempts,
                                        }),
                                    )
                                    .ok();

                                sleep(Duration::from_millis(delay_ms)).await;
                                if !inner.running.load(Ordering::SeqCst) {
                                    break;
                                }

                                // Try to re-open the port
                                let profile_opt = inner.profile.lock().unwrap().clone();
                                if let Some(ref profile) = profile_opt {
                                    match serialport::new(&profile.port, profile.baud_rate)
                                        .data_bits(parse_data_bits(profile.data_bits))
                                        .parity(parse_parity(&profile.parity))
                                        .stop_bits(parse_stop_bits(profile.stop_bits))
                                        .flow_control(parse_flow_control(&profile.flow_control))
                                        .timeout(std::time::Duration::from_millis(10))
                                        .open()
                                    {
                                        Ok(mut new_port) => {
                                            new_port.write_data_terminal_ready(true).ok();
                                            new_port.write_request_to_send(true).ok();
                                            std::thread::sleep(
                                                std::time::Duration::from_millis(50),
                                            );

                                            // Check running flag inside port lock to avoid
                                            // re-opening a port after close() was called
                                            let mut pguard = inner.port.lock().unwrap();
                                            if !inner.running.load(Ordering::SeqCst) {
                                                break;
                                            }
                                            *pguard = Some(new_port);
                                            parser = FrameParser::new();
                                            let reconn_id = format!(
                                                "serial_{}",
                                                profile.port
                                            );

                                            app_handle
                                                .emit(
                                                    "connection/status_changed",
                                                    serde_json::json!({
                                                        "status": "connected",
                                                        "connection_type": "serial",
                                                        "id": reconn_id,
                                                        "port_name": profile.port,
                                                    }),
                                                )
                                                .ok();

                                            tracing::info!(
                                                "Serial port {} reconnected after {} attempts",
                                                profile.port,
                                                attempt
                                            );
                                            break;
                                        }
                                        Err(e) => {
                                            tracing::warn!(
                                                "Reconnect attempt {}/{} failed: {}",
                                                attempt,
                                                max_attempts,
                                                e
                                            );
                                        }
                                    }
                                } else {
                                    break;
                                }
                            }
                            continue;
                        }

                        if let Some(n) = read_result {
                            if n > 0 {
                                inner.rx_bytes.fetch_add(n as u64, Ordering::SeqCst);
                                let data = buf[..n].to_vec();
                                let ts = chrono_now_ms();
                                app_handle
                                    .emit(
                                        "serial/rx",
                                        serde_json::json!({
                                            "timestamp_ms": ts,
                                            "data": data,
                                        }),
                                    )
                                    .ok();

                                // Parse text protocol frames
                                let frames = parser.feed(&data, &conn_id);
                                for frame in &frames {
                                    app_handle.emit("stream/frame", frame).ok();
                                    RECORDER.record_frame(frame);
                                }
                                if !frames.is_empty() {
                                    if let Ok(mut rb) = inner.frame_buffer.lock() {
                                        for frame in frames {
                                            rb.push(frame);
                                        }
                                    }
                                }
                            }
                        }

                        sleep(Duration::from_millis(5)).await;
                    }
                });

                Ok(())
            }
            Err(e) => {
                let msg = format!("Failed to open {}: {}", profile.port, e);
                state.set_error(&msg);
                Err(msg)
            }
        }
    }

    pub fn write(&self, data: &[u8]) -> Result<usize, String> {
        let mut port_guard = self.inner.port.lock().unwrap();
        if let Some(ref mut p) = *port_guard {
            let mut written = 0;
            let len = data.len();
            // Manual write with retry to avoid indefinite hang from write_all
            // (serialport crate doesn't support write timeout on Windows)
            for _ in 0..100 {
                match p.write(&data[written..]) {
                    Ok(n) => {
                        written += n;
                        if written >= len {
                            self.inner.tx_bytes.fetch_add(len as u64, Ordering::SeqCst);
                            return Ok(len);
                        }
                    }
                    Err(e) if e.kind() == std::io::ErrorKind::TimedOut => {
                        // Write timed out — retry
                        continue;
                    }
                    Err(e) => return Err(format!("Write error: {}", e)),
                }
            }
            Err("Write timeout after 100 retries".into())
        } else {
            Err("Port not open".into())
        }
    }

    pub fn close(&self) {
        self.inner.running.store(false, Ordering::SeqCst);
        std::thread::sleep(std::time::Duration::from_millis(20));

        // Drop port BEFORE acquiring state lock (avoid ABBA deadlock with open())
        {
            let mut port_guard = self.inner.port.lock().unwrap();
            *port_guard = None;
        } // port_guard dropped here

        let mut state = self.state.lock().unwrap();
        let port_name = state.port_name.clone();
        state.set_disconnected();
        tracing::info!("Serial port closed");

        // Emit disconnected status so the frontend updates
        if let Some(ref app) = *self.inner.app_handle.lock().unwrap() {
            app.emit(
                "connection/status_changed",
                serde_json::json!({
                    "status": "idle",
                    "connection_type": "serial",
                    "id": null,
                    "port_name": port_name,
                }),
            )
            .ok();
        }
    }

    pub fn set_dtr(&self, state_val: bool) -> Result<(), String> {
        let mut port_guard = self.inner.port.lock().unwrap();
        if let Some(ref mut p) = *port_guard {
            p.write_data_terminal_ready(state_val)
                .map_err(|e| format!("DTR error: {}", e))
        } else {
            Err("Port not open".into())
        }
    }

    pub fn set_rts(&self, state_val: bool) -> Result<(), String> {
        let mut port_guard = self.inner.port.lock().unwrap();
        if let Some(ref mut p) = *port_guard {
            p.write_request_to_send(state_val)
                .map_err(|e| format!("RTS error: {}", e))
        } else {
            Err("Port not open".into())
        }
    }

    pub fn clear_buffers(&self) -> Result<(), String> {
        let mut port_guard = self.inner.port.lock().unwrap();
        if let Some(ref mut p) = *port_guard {
            p.clear(serialport::ClearBuffer::All)
                .map_err(|e| format!("Clear error: {}", e))
        } else {
            Err("Port not open".into())
        }
    }

    pub fn get_stats(&self) -> SerialStats {
        SerialStats {
            rx_bytes: self.inner.rx_bytes.load(Ordering::SeqCst),
            tx_bytes: self.inner.tx_bytes.load(Ordering::SeqCst),
        }
    }

    pub fn get_status(&self) -> ConnectionState {
        self.state.lock().unwrap().clone()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialStats {
    pub rx_bytes: u64,
    pub tx_bytes: u64,
}

fn parse_data_bits(bits: u8) -> serialport::DataBits {
    match bits {
        5 => serialport::DataBits::Five,
        6 => serialport::DataBits::Six,
        7 => serialport::DataBits::Seven,
        _ => serialport::DataBits::Eight,
    }
}

fn parse_parity(parity: &str) -> serialport::Parity {
    match parity.to_lowercase().as_str() {
        "odd" => serialport::Parity::Odd,
        "even" => serialport::Parity::Even,
        _ => serialport::Parity::None,
    }
}

fn parse_stop_bits(bits: u8) -> serialport::StopBits {
    match bits {
        2 => serialport::StopBits::Two,
        _ => serialport::StopBits::One,
    }
}

fn parse_flow_control(flow: &str) -> serialport::FlowControl {
    match flow.to_lowercase().as_str() {
        "hardware" | "rtscts" => serialport::FlowControl::Hardware,
        "software" | "xonxoff" => serialport::FlowControl::Software,
        _ => serialport::FlowControl::None,
    }
}

/// On Windows, read Bluetooth SPP COM port mappings from the registry.
/// Bluetooth SPP ports are registered under BTHPORT.
fn bluetooth_comports() -> Vec<String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::*;
        use winreg::RegKey;
        let path = r"SYSTEM\CurrentControlSet\Services\BTHPORT\Parameters\Devices";
        if let Ok(key) = RegKey::predef(HKEY_LOCAL_MACHINE).open_subkey(path) {
            let mut ports = Vec::new();
            for name in key.enum_keys().filter_map(|k| k.ok()) {
                if let Ok(dev_key) = key.open_subkey(&name) {
                    if let Ok(port_val) = dev_key.get_value::<u32, _>("Port") {
                        ports.push(format!("COM{}", port_val));
                    }
                }
            }
            return ports;
        }
        Vec::new()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

fn chrono_now_ms() -> u64 {
    use std::time::SystemTime;
    SystemTime::now()
        .duration_since(SystemTime::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}
