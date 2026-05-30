use serde::{Deserialize, Serialize};
use std::collections::HashSet;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClassicBtDevice {
    pub name: String,
    pub address: String,
}

/// Scan for classic Bluetooth devices.
/// Phase 1: returns paired/remembered devices immediately (no inquiry).
/// Phase 2: active inquiry (~5s) to find new discoverable devices.
pub fn scan_classic(max_devices: usize) -> Vec<ClassicBtDevice> {
    let mut devices = Vec::new();
    #[cfg(target_os = "windows")]
    {
        // Phase 1: paired/remembered only (instant)
        find_bt(false, 0, &mut devices, max_devices);
        // Phase 2: active inquiry for discoverable (~5s)
        if devices.len() < max_devices {
            find_bt(true, 4, &mut devices, max_devices);
        }
    }
    devices
}

#[cfg(target_os = "windows")]
fn find_bt(inquiry: bool, timeout: u8, devices: &mut Vec<ClassicBtDevice>, max: usize) {
    use std::mem::{size_of, transmute, zeroed};
    use windows::Win32::Devices::Bluetooth::*;
    use windows::Win32::Foundation::BOOL;

    let known: HashSet<String> = devices.iter().map(|d| d.address.clone()).collect();

    unsafe {
        let mut sp: BLUETOOTH_DEVICE_SEARCH_PARAMS = zeroed();
        sp.dwSize = size_of::<BLUETOOTH_DEVICE_SEARCH_PARAMS>() as u32;
        sp.fReturnAuthenticated = BOOL(1);
        sp.fReturnRemembered = BOOL(1);
        sp.fReturnUnknown = BOOL(1);
        sp.fReturnConnected = BOOL(1);
        sp.fIssueInquiry = if inquiry { BOOL(1) } else { BOOL(0) };
        sp.cTimeoutMultiplier = timeout;

        let mut di: BLUETOOTH_DEVICE_INFO = zeroed();
        di.dwSize = size_of::<BLUETOOTH_DEVICE_INFO>() as u32;

        if let Ok(handle) = BluetoothFindFirstDevice(&sp, &mut di) {
            loop {
                let name = String::from_utf16_lossy(&di.szName)
                    .split('\0').next().unwrap_or("").trim().to_string();

                if !name.is_empty() {
                    let addr: u64 = transmute(di.Address);
                    let addr_str = format!(
                        "{:02X}:{:02X}:{:02X}:{:02X}:{:02X}:{:02X}",
                        ((addr >> 40) & 0xFF) as u8, ((addr >> 32) & 0xFF) as u8,
                        ((addr >> 24) & 0xFF) as u8, ((addr >> 16) & 0xFF) as u8,
                        ((addr >> 8) & 0xFF) as u8, (addr & 0xFF) as u8,
                    );
                    if !known.contains(&addr_str) {
                        devices.push(ClassicBtDevice { name, address: addr_str });
                        if devices.len() >= max { break; }
                    }
                }
                di.dwSize = size_of::<BLUETOOTH_DEVICE_INFO>() as u32;
                if BluetoothFindNextDevice(handle, &mut di).is_err() { break; }
            }
            BluetoothFindDeviceClose(handle);
        } else if !inquiry {
            tracing::warn!("Classic BT: no paired/remembered devices");
        }
    }
}
