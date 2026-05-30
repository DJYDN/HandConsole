use crate::config::BleProfile;
use crate::connection_state::{self, ConnectionState, ConnectionStatus, ConnectionType};
use crate::frame_parser::FrameParser;
use crate::ring_buffer::RingBuffer;
use crate::session::RECORDER;
use btleplug::api::{
    Central, CharPropFlags, Characteristic, Manager as _, Peripheral as _, ScanFilter,
};
use btleplug::platform::{Adapter, Manager, Peripheral};
use futures::StreamExt;
use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter};
use tokio::sync::oneshot;
use tokio::time::{sleep, Duration};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BleDeviceInfo {
    pub name: String,
    pub address: String,
    pub rssi: Option<i16>,
    pub protocol: String, // "BLE" or "Classic"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BleServiceInfo {
    pub uuid: String,
    pub characteristics: Vec<BleCharInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BleCharInfo {
    pub uuid: String,
    pub properties: Vec<String>,
}

/// Manages BLE operations on a dedicated thread with its own tokio runtime.
/// This avoids Send issues with btleplug's platform-level types.
pub struct BleManager {
    pub state: Mutex<ConnectionState>,
    inner: Arc<BleInner>,
    rt: tokio::runtime::Runtime,
}

struct BleInner {
    manager: Mutex<Option<Manager>>,
    adapter_addr: Mutex<Option<String>>,
    peripheral_id: Mutex<Option<String>>,
    peripheral_name: Mutex<Option<String>>,
    running: AtomicBool,
    rx_bytes: AtomicU64,
    tx_bytes: AtomicU64,
    app_handle: Mutex<Option<AppHandle>>,
    frame_buffer: Arc<Mutex<RingBuffer>>,
    profile: Mutex<Option<BleProfile>>,
    stop_tx: Mutex<Option<oneshot::Sender<()>>>,
}

impl BleManager {
    pub fn new() -> Self {
        let rt = tokio::runtime::Builder::new_current_thread()
            .enable_all()
            .build()
            .expect("BLE runtime");

        Self {
            state: Mutex::new(ConnectionState::new(ConnectionType::Ble, 5)),
            inner: Arc::new(BleInner {
                manager: Mutex::new(None),
                adapter_addr: Mutex::new(None),
                peripheral_id: Mutex::new(None),
                peripheral_name: Mutex::new(None),
                running: AtomicBool::new(false),
                rx_bytes: AtomicU64::new(0),
                tx_bytes: AtomicU64::new(0),
                app_handle: Mutex::new(None),
                frame_buffer: Arc::new(Mutex::new(RingBuffer::new(10000))),
                profile: Mutex::new(None),
                stop_tx: Mutex::new(None),
            }),
            rt,
        }
    }

    fn ensure_manager(&self) -> Result<(), String> {
        if self.inner.manager.lock().unwrap().is_some() {
            return Ok(());
        }
        self.rt.block_on(async {
            let manager = Manager::new()
                .await
                .map_err(|e| format!("BLE manager: {}", e))?;
            *self.inner.manager.lock().unwrap() = Some(manager);
            Ok(())
        })
    }

    fn adapter(&self) -> Result<Adapter, String> {
        self.ensure_manager()?;
        self.rt.block_on(async {
            let manager = self.inner.manager.lock().unwrap();
            let manager = manager.as_ref().ok_or("No BLE manager")?;
            let adapters = manager
                .adapters()
                .await
                .map_err(|e| format!("BLE adapters: {}", e))?;
            adapters.into_iter().next().ok_or_else(|| "No BLE adapter found".to_string())
        })
    }
}

// ---- Scan ----

#[tauri::command]
pub fn scan_ble(
    ble: tauri::State<BleManager>,
    app_handle: AppHandle,
) -> Result<(), String> {
    *ble.inner.app_handle.lock().unwrap() = Some(app_handle.clone());

    // Create new Manager + Adapter on a dedicated thread to avoid COM/thread issues.
    // btleplug on Windows uses WinRT which requires STA-like threading.
    std::thread::Builder::new()
        .name("ble-scan".into())
        .spawn(move || {
            let rt = match tokio::runtime::Builder::new_current_thread()
                .enable_all()
                .build()
            {
                Ok(r) => r,
                Err(e) => {
                    tracing::error!("BLE rt error: {}", e);
                    return;
                }
            };

            // First: scan for Classic Bluetooth devices (synchronous Win32 API)
            let classic_devices = crate::bt_classic::scan_classic(20);
            let names: Vec<&str> = classic_devices.iter().map(|d| d.name.as_str()).collect();
            tracing::info!("Classic BT devices ({}): {:?}", classic_devices.len(), names);
            for d in &classic_devices {
                app_handle
                    .emit(
                        "ble/device_found",
                        &BleDeviceInfo {
                            name: d.name.clone(),
                            address: d.address.clone(),
                            rssi: None,
                            protocol: "Classic".into(),
                        },
                    )
                    .ok();
            }

            rt.block_on(async {
                // Create fresh Manager + Adapter on this thread
                let manager = match Manager::new().await {
                    Ok(m) => m,
                    Err(e) => {
                        tracing::error!("BLE Manager: {}", e);
                        app_handle.emit("ble/scan_complete",
                            serde_json::json!({"error": format!("BLE init: {}", e)})).ok();
                        return;
                    }
                };
                let adapters = match manager.adapters().await {
                    Ok(a) => a,
                    Err(e) => {
                        tracing::error!("BLE adapters: {}", e);
                        app_handle.emit("ble/scan_complete",
                            serde_json::json!({"error": format!("BLE adapters: {}", e)})).ok();
                        return;
                    }
                };
                let adapter = match adapters.into_iter().next() {
                    Some(a) => a,
                    None => {
                        tracing::error!("No BLE adapter");
                        app_handle.emit("ble/scan_complete",
                            serde_json::json!({"error": "No BLE adapter found".to_string()})).ok();
                        return;
                    }
                };

                tracing::info!("BLE adapter ready, starting scan...");
                if let Err(e) = adapter.start_scan(ScanFilter::default()).await {
                    tracing::error!("BLE scan start: {}", e);
                    app_handle.emit("ble/scan_complete",
                        serde_json::json!({"error": format!("scan start: {}", e)})).ok();
                    return;
                }

                let start = tokio::time::Instant::now();
                let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();

                // Scan for ~6 seconds (fast: first poll immediate, then 6×1s)
                for poll_num in 0..7 {
                    if poll_num > 0 {
                        sleep(Duration::from_millis(1000)).await;
                    }
                    match adapter.peripherals().await {
                        Ok(peripherals) => {
                            for p in peripherals.iter() {
                                let addr = p.id().to_string();
                                if seen.contains(&addr) { continue; }
                                seen.insert(addr.clone());
                                let name = get_name_aggressive(p).await;
                                let rssi = get_rssi(p).await;
                                app_handle.emit("ble/device_found",
                                    &BleDeviceInfo { name, address: addr, rssi, protocol: "BLE".into() }).ok();
                            }
                        }
                        Err(e) => tracing::warn!("BLE poll: {}", e),
                    }
                }

                adapter.stop_scan().await.ok();
                tracing::info!("BLE scan done: {} devices", seen.len());
                app_handle.emit("ble/scan_complete", serde_json::json!({"error": null})).ok();
            });
        })
        .map_err(|e| format!("spawn: {}", e))?;

    Ok(())
}

// ---- Connect ----

#[tauri::command]
pub fn connect_ble(
    ble: tauri::State<BleManager>,
    app_handle: AppHandle,
    profile_json: String,
) -> Result<(), String> {
    let profile: BleProfile =
        serde_json::from_str(&profile_json).map_err(|e| format!("Invalid BLE profile: {}", e))?;

    {
        let mut state = ble.state.lock().unwrap();
        state.status = ConnectionStatus::Connecting;
    }

    let adapter = ble.adapter()?;
    let profile_clone = profile.clone();
    let inner = ble.inner.clone();

    let target = ble.rt.block_on(async {
        // Retry peripheral list up to 3 times with delay (devices may not be cached yet)
        let mut peripherals = vec![];
        for attempt in 0..3 {
            if attempt > 0 {
                sleep(Duration::from_millis(500)).await;
            }
            match adapter.peripherals().await {
                Ok(list) if !list.is_empty() => {
                    peripherals = list;
                    break;
                }
                _ => continue,
            }
        }

        // Find device by address
        let mut target: Option<Peripheral> = None;
        for p in peripherals.iter() {
            let id = p.id().to_string();
            if id == profile_clone.device_address
                || id.replace(':', "").to_lowercase() == profile_clone.device_address.replace(':', "").to_lowercase()
            {
                target = Some(p.clone());
                break;
            }
        }

        let target = target.ok_or_else(|| {
            format!(
                "Device '{}' not found. Scan again and retry.",
                profile_clone.name
            )
        })?;

        target
            .connect()
            .await
            .map_err(|e| format!("BLE connect: {}", e))?;

        target
            .discover_services()
            .await
            .map_err(|e| format!("BLE discover: {}", e))?;

        Ok::<_, String>(target)
    })?;

    let id = format!("ble_{}", profile.device_address);
    *inner.peripheral_id.lock().unwrap() = Some(profile.device_address.clone());
    *inner.peripheral_name.lock().unwrap() = Some(profile.name.clone());
    *inner.app_handle.lock().unwrap() = Some(app_handle.clone());
    *inner.profile.lock().unwrap() = Some(profile.clone());
    inner.running.store(true, Ordering::SeqCst);

    // Spawn notification listener on the dedicated runtime
    let (stop_tx, stop_rx) = oneshot::channel::<()>();
    *inner.stop_tx.lock().unwrap() = Some(stop_tx);

    let notify_inner = inner.clone();
    let conn_id = id.clone();

    ble.rt.spawn(async move {
        let notification_stream = match target.notifications().await {
            Ok(stream) => stream,
            Err(e) => {
                tracing::error!("BLE notification stream: {}", e);
                return;
            }
        };

        let mut parser = FrameParser::new();
        let stop_rx = stop_rx;
        tokio::pin!(notification_stream);
        tokio::pin!(stop_rx);

        loop {
            tokio::select! {
                Some(data) = notification_stream.next() => {
                    let n = data.value.len();
                    notify_inner.rx_bytes.fetch_add(n as u64, Ordering::SeqCst);
                    let ts = chrono_now_ms();

                    if let Some(ref app) = *notify_inner.app_handle.lock().unwrap() {
                        app.emit(
                            "ble/rx",
                            serde_json::json!({
                                "timestamp_ms": ts,
                                "data": data.value,
                            }),
                        )
                        .ok();
                    }

                    let frames = parser.feed(&data.value, &conn_id);
                    for frame in &frames {
                        if let Some(ref app) = *notify_inner.app_handle.lock().unwrap() {
                            app.emit("stream/frame", frame).ok();
                        }
                        RECORDER.record_frame(frame);
                    }
                    if !frames.is_empty() {
                        if let Ok(mut rb) = notify_inner.frame_buffer.lock() {
                            for frame in frames {
                                rb.push(frame);
                            }
                        }
                    }
                }
                _ = &mut stop_rx => {
                    tracing::info!("BLE notification listener stopped");
                    break;
                }
                _ = sleep(Duration::from_millis(100)) => {}
            }

            if !notify_inner.running.load(Ordering::SeqCst) {
                break;
            }
        }
    });

    // Emit connected status
    {
        let mut state = ble.state.lock().unwrap();
        state.set_connected(&id, &profile.name);
    }
    app_handle
        .emit(
            "connection/status_changed",
            serde_json::json!({
                "status": "connected",
                "connection_type": "ble",
                "id": id,
                "port_name": profile.name,
            }),
        )
        .ok();

    tracing::info!("BLE connected to {}", profile.name);
    Ok(())
}

// ---- Disconnect ----

#[tauri::command]
pub fn disconnect_ble(ble: tauri::State<BleManager>) -> Result<(), String> {
    ble.inner.running.store(false, Ordering::SeqCst);

    // Signal the notification listener to stop
    if let Some(tx) = ble.inner.stop_tx.lock().unwrap().take() {
        tx.send(()).ok();
    }

    let peripheral_id = ble.inner.peripheral_id.lock().unwrap().clone();
    if let Some(peripheral_id) = peripheral_id {
        let adapter = ble.adapter()?;
        ble.rt.block_on(async {
            let peripherals = adapter
                .peripherals()
                .await
                .map_err(|e| format!("Get peripherals: {}", e))?;

            if let Some(p) = peripherals.iter().find(|p| p.id().to_string() == peripheral_id) {
                p.disconnect()
                    .await
                    .map_err(|e| format!("BLE disconnect: {}", e))?;
            }

            Ok::<(), String>(())
        })?;
    }

    *ble.inner.peripheral_id.lock().unwrap() = None;
    *ble.inner.peripheral_name.lock().unwrap() = None;
    *ble.inner.profile.lock().unwrap() = None;

    let mut state = ble.state.lock().unwrap();
    let name = state.port_name.clone();
    state.set_disconnected();
    tracing::info!("BLE disconnected");

    if let Some(ref app) = *ble.inner.app_handle.lock().unwrap() {
        app.emit(
            "connection/status_changed",
            serde_json::json!({
                "status": "idle",
                "connection_type": "ble",
                "id": null,
                "port_name": name,
            }),
        )
        .ok();
    }

    Ok(())
}

// ---- Service Discovery ----

#[tauri::command]
pub fn ble_discover_services(ble: tauri::State<BleManager>) -> Result<String, String> {
    let peripheral_id = ble
        .inner
        .peripheral_id
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not connected")?;

    let adapter = ble.adapter()?;

    ble.rt.block_on(async {
        let peripherals = adapter
            .peripherals()
            .await
            .map_err(|e| format!("Get peripherals: {}", e))?;

        let p = peripherals
            .iter()
            .find(|p| p.id().to_string() == peripheral_id)
            .ok_or("Device no longer available")?;

        let services = p.services();
        let result: Vec<BleServiceInfo> = services
            .iter()
            .map(|s| {
                let chars: Vec<BleCharInfo> = s
                    .characteristics
                    .iter()
                    .map(|c| {
                        let props = characteristic_props_to_strings(&c.properties);
                        BleCharInfo {
                            uuid: c.uuid.to_string(),
                            properties: props,
                        }
                    })
                    .collect();
                BleServiceInfo {
                    uuid: s.uuid.to_string(),
                    characteristics: chars,
                }
            })
            .collect();

        serde_json::to_string(&result).map_err(|e| e.to_string())
    })
}

// ---- Subscribe ----

#[tauri::command]
pub fn ble_subscribe(ble: tauri::State<BleManager>, char_uuid: String) -> Result<(), String> {
    let peripheral_id = ble
        .inner
        .peripheral_id
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not connected")?;

    let adapter = ble.adapter()?;

    ble.rt.block_on(async {
        let peripherals = adapter
            .peripherals()
            .await
            .map_err(|e| format!("Get peripherals: {}", e))?;

        let p = peripherals
            .iter()
            .find(|p| p.id().to_string() == peripheral_id)
            .ok_or("Device no longer available")?;

        let chars = find_characteristic(&p, &char_uuid)?;
        for char in &chars {
            p.subscribe(char)
                .await
                .map_err(|e| format!("BLE subscribe: {}", e))?;
            tracing::info!("Subscribed to {}", char_uuid);
        }
        Ok(())
    })
}

// ---- Write ----

#[tauri::command]
pub fn ble_write(
    ble: tauri::State<BleManager>,
    char_uuid: String,
    data: Vec<u8>,
) -> Result<usize, String> {
    let peripheral_id = ble
        .inner
        .peripheral_id
        .lock()
        .unwrap()
        .clone()
        .ok_or("Not connected")?;

    let adapter = ble.adapter()?;

    let result = ble.rt.block_on(async {
        let peripherals = adapter
            .peripherals()
            .await
            .map_err(|e| format!("Get peripherals: {}", e))?;

        let p = peripherals
            .iter()
            .find(|p| p.id().to_string() == peripheral_id)
            .ok_or("Device no longer available")?;

        let chars = find_characteristic(&p, &char_uuid)?;
        if chars.is_empty() {
            return Err(format!("Characteristic {} not found", char_uuid));
        }

        p.write(
            &chars[0],
            &data,
            btleplug::api::WriteType::WithoutResponse,
        )
        .await
        .map_err(|e| format!("BLE write: {}", e))?;

        Ok(data.len())
    })?;

    ble.inner.tx_bytes.fetch_add(data.len() as u64, Ordering::SeqCst);
    Ok(result)
}

// ---- Status ----

#[tauri::command]
pub fn get_ble_status(
    ble: tauri::State<BleManager>,
) -> Result<connection_state::ConnectionState, String> {
    Ok(ble.state.lock().unwrap().clone())
}

/// Try to get a BLE device's advertised name.
async fn get_name_aggressive(p: &Peripheral) -> String {
    let addr = p.id().to_string();
    let fallback = {
        let short = if addr.len() > 8 {
            addr[addr.len().saturating_sub(8)..].to_string()
        } else {
            addr.clone()
        };
        format!("BLE-{}", short)
    };

    // Fast retry: just 2 attempts with short delay
    for &delay in &[0u64, 200] {
        if delay > 0 {
            sleep(Duration::from_millis(delay)).await;
        }
        if let Ok(Some(props)) = p.properties().await {
            if let Some(name) = props.local_name.as_deref().filter(|n| !n.is_empty()) {
                return name.to_string();
            }
        }
    }
    fallback
}

async fn get_rssi(p: &Peripheral) -> Option<i16> {
    p.properties().await.ok().flatten().and_then(|p| p.rssi)
}

// ---- Helpers ----

fn find_characteristic(peripheral: &Peripheral, uuid_str: &str) -> Result<Vec<Characteristic>, String> {
    let search_uuid = uuid_str
        .parse::<uuid::Uuid>()
        .map_err(|e| format!("Invalid UUID '{}': {}", uuid_str, e))?;

    let mut results = Vec::new();
    for service in peripheral.services() {
        for char in &service.characteristics {
            if char.uuid == search_uuid
                || char.uuid.to_string().to_uppercase() == uuid_str.to_uppercase()
            {
                results.push(char.clone());
            }
        }
    }

    if results.is_empty() {
        Err(format!("Characteristic {} not found", uuid_str))
    } else {
        Ok(results)
    }
}

fn characteristic_props_to_strings(props: &CharPropFlags) -> Vec<String> {
    let mut result = Vec::new();
    if props.contains(CharPropFlags::READ) {
        result.push("READ".to_string());
    }
    if props.contains(CharPropFlags::WRITE) {
        result.push("WRITE".to_string());
    }
    if props.contains(CharPropFlags::WRITE_WITHOUT_RESPONSE) {
        result.push("WRITE_NO_RSP".to_string());
    }
    if props.contains(CharPropFlags::NOTIFY) {
        result.push("NOTIFY".to_string());
    }
    if props.contains(CharPropFlags::INDICATE) {
        result.push("INDICATE".to_string());
    }
    result
}

fn chrono_now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}
