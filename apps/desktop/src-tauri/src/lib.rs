#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ble_manager;
mod bt_classic;
mod logger;
mod config;
mod frame;
mod ring_buffer;
mod serial_manager;
mod connection_state;
mod simulator;
mod csv_export;
mod diagnostics;
mod frame_parser;
mod log_reader;
mod session;

use ble_manager::BleManager;
use config::ConfigManager;
use serial_manager::{SerialManager, SerialStats};
use simulator::{Simulator, SimulatorConfig};
use tauri::{AppHandle, State};
use serde::Serialize;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    logger::init();

    tracing::info!("HandConsole starting...");

    let config_manager = ConfigManager::new();
    let serial_manager = SerialManager::new();
    let simulator = Simulator::new();
    let ble_manager = BleManager::new();

    tauri::Builder::default()
        .manage(config_manager)
        .manage(serial_manager)
        .manage(simulator)
        .manage(ble_manager)
        .invoke_handler(tauri::generate_handler![
            config::get_all_config,
            config::get_app_settings,
            config::set_app_settings,
            config::get_connection_profiles,
            config::save_serial_profile,
            config::save_ble_profile,
            config::get_calibration_profiles,
            config::save_calibration_profile,
            config::delete_calibration_profile,
            config::set_active_calibration,
            config::get_themes,
            config::set_active_theme,
            config::get_workspace_layout,
            config::save_workspace_layout,
            config::reset_config,
            list_serial_ports,
            open_serial_port,
            close_serial_port,
            serial_write,
            serial_set_dtr,
            serial_set_rts,
            serial_get_stats,
            serial_clear_buffers,
            simulator_start,
            simulator_stop,
            simulator_set_mode,
            simulator_get_state,
            get_connection_status,
            csv_export::export_csv,
            log_reader::get_log_files,
            log_reader::read_log_file,
            diagnostics::export_diagnostics_package,
            session::start_recording,
            session::stop_recording,
            session::list_sessions,
            session::delete_session,
            session::start_playback,
            session::stop_playback,
            session::get_session_frames,
            ble_manager::scan_ble,
            ble_manager::connect_ble,
            ble_manager::disconnect_ble,
            ble_manager::ble_discover_services,
            ble_manager::ble_subscribe,
            ble_manager::ble_write,
        ])
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_window_state::Builder::new().build())
        .setup(|_app| {
            tracing::info!("Tauri app setup complete");
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

// ---- Serial Port Commands ----

#[tauri::command]
fn list_serial_ports(serial: State<SerialManager>) -> Result<Vec<serial_manager::SerialPortInfo>, String> {
    Ok(serial.scan_ports())
}

#[tauri::command]
async fn open_serial_port(
    app_handle: AppHandle,
    serial: State<'_, SerialManager>,
    profile_json: String,
) -> Result<(), String> {
    let profile: config::SerialProfile =
        serde_json::from_str(&profile_json).map_err(|e| e.to_string())?;
    serial.open(app_handle, &profile)
}

#[tauri::command]
fn close_serial_port(serial: State<SerialManager>) -> Result<(), String> {
    serial.close();
    Ok(())
}

#[tauri::command]
fn serial_write(serial: State<SerialManager>, data: Vec<u8>) -> Result<usize, String> {
    serial.write(&data)
}

#[tauri::command]
fn serial_set_dtr(serial: State<SerialManager>, state: bool) -> Result<(), String> {
    serial.set_dtr(state)
}

#[tauri::command]
fn serial_set_rts(serial: State<SerialManager>, state: bool) -> Result<(), String> {
    serial.set_rts(state)
}

#[tauri::command]
fn serial_get_stats(serial: State<SerialManager>) -> Result<SerialStats, String> {
    Ok(serial.get_stats())
}

#[tauri::command]
fn serial_clear_buffers(serial: State<SerialManager>) -> Result<(), String> {
    serial.clear_buffers()
}

#[tauri::command]
fn get_connection_status(serial: State<SerialManager>) -> Result<connection_state::ConnectionState, String> {
    Ok(serial.get_status())
}

// ---- Simulator Commands ----

#[tauri::command]
async fn simulator_start(
    app_handle: AppHandle,
    simulator: State<'_, Simulator>,
    config_json: Option<String>,
) -> Result<(), String> {
    let config = match config_json {
        Some(json) => Some(serde_json::from_str::<SimulatorConfig>(&json).map_err(|e| e.to_string())?),
        None => None,
    };
    simulator.start(app_handle, config);
    Ok(())
}

#[tauri::command]
fn simulator_stop(simulator: State<Simulator>) -> Result<(), String> {
    simulator.stop();
    Ok(())
}

#[tauri::command]
fn simulator_set_mode(
    simulator: State<Simulator>,
    mode_json: String,
) -> Result<(), String> {
    let config: SimulatorConfig = serde_json::from_str(&mode_json).map_err(|e| e.to_string())?;
    simulator.set_config(config);
    Ok(())
}

#[derive(Serialize)]
struct SimulatorStatusPayload {
    running: bool,
    config: SimulatorConfig,
}

#[tauri::command]
fn simulator_get_state(simulator: State<Simulator>) -> Result<SimulatorStatusPayload, String> {
    Ok(SimulatorStatusPayload {
        running: simulator.is_running(),
        config: simulator.get_config(),
    })
}
