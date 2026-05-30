use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::State;

// ---- Data Structures ----

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct AppSettings {
    pub first_launch: bool,
    pub language: String,
    pub max_channels: usize,
    pub default_sample_rate_hz: u32,
    pub app_version: String,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            first_launch: true,
            language: "zh-CN".into(),
            max_channels: 16,
            default_sample_rate_hz: 50,
            app_version: env!("CARGO_PKG_VERSION").into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SerialProfile {
    pub name: String,
    pub port: String,
    pub baud_rate: u32,
    pub data_bits: u8,
    pub parity: String,
    pub stop_bits: u8,
    pub flow_control: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BleProfile {
    pub name: String,
    pub device_address: String,
    pub service_uuid: String,
    pub char_uuid: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ConnectionProfiles {
    pub serial: Vec<SerialProfile>,
    pub ble: Vec<BleProfile>,
    pub recent: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FingerMapping {
    pub mcp_max_deg: f32,
    pub pip_ratio: f32,
    pub dip_ratio: f32,
    pub invert: bool,
    pub deadzone: f32,
    pub smooth_alpha: f32,
}

impl Default for FingerMapping {
    fn default() -> Self {
        Self {
            mcp_max_deg: 75.0,
            pip_ratio: 0.72,
            dip_ratio: 0.55,
            invert: false,
            deadzone: 0.02,
            smooth_alpha: 0.25,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CalibrationProfile {
    pub profile_name: String,
    pub handedness: String,
    pub sensor_min: std::collections::HashMap<String, f32>,
    pub sensor_max: std::collections::HashMap<String, f32>,
    pub mapping: std::collections::HashMap<String, FingerMapping>,
    pub imu_enabled: bool,
    pub imu_zero_roll: f32,
    pub imu_zero_pitch: f32,
    pub imu_zero_yaw: f32,
}

impl Default for CalibrationProfile {
    fn default() -> Self {
        let mut sensor_min = std::collections::HashMap::new();
        let mut sensor_max = std::collections::HashMap::new();
        let mut mapping = std::collections::HashMap::new();
        for finger in &["thumb", "index", "middle", "ring", "pinky"] {
            sensor_min.insert(finger.to_string(), 0.0);
            sensor_max.insert(finger.to_string(), 1023.0);
            mapping.insert(finger.to_string(), FingerMapping::default());
        }
        Self {
            profile_name: "default".into(),
            handedness: "right".into(),
            sensor_min,
            sensor_max,
            mapping,
            imu_enabled: true,
            imu_zero_roll: 0.0,
            imu_zero_pitch: 0.0,
            imu_zero_yaw: 0.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct CalibrationProfiles {
    pub profiles: Vec<CalibrationProfile>,
    pub active_profile: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ThemeColors {
    pub bg_primary: String,
    pub bg_panel: String,
    pub text_primary: String,
    pub text_secondary: String,
    pub accent: String,
    pub success: String,
    pub warning: String,
    pub danger: String,
    pub border: String,
}

impl Default for ThemeColors {
    fn default() -> Self {
        Self {
            bg_primary: "#121417".into(),
            bg_panel: "#1B1F24".into(),
            text_primary: "#E7EDF3".into(),
            text_secondary: "#8B949E".into(),
            accent: "#3BA4FF".into(),
            success: "#42C97A".into(),
            warning: "#FFB020".into(),
            danger: "#FF5C5C".into(),
            border: "#30363D".into(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ThemeFont {
    pub family: String,
    pub size_sm: u32,
    pub size_md: u32,
    pub size_lg: u32,
}

impl Default for ThemeFont {
    fn default() -> Self {
        Self {
            family: "Segoe UI".into(),
            size_sm: 12,
            size_md: 14,
            size_lg: 16,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default)]
pub struct ThemeProfile {
    pub name: String,
    pub colors: ThemeColors,
    pub font: ThemeFont,
}

impl Default for ThemeProfile {
    fn default() -> Self {
        Self {
            name: "dark_lab".into(),
            colors: ThemeColors::default(),
            font: ThemeFont::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct ThemeProfiles {
    pub themes: Vec<ThemeProfile>,
    pub active_theme: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct WorkspaceLayout {
    pub sidebar_width: u32,
    pub active_page: String,
    pub dock_layout: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct AllConfigs {
    pub app: AppSettings,
    pub connections: ConnectionProfiles,
    pub calibrations: CalibrationProfiles,
    pub themes: ThemeProfiles,
    pub layout: WorkspaceLayout,
    pub config_version: u32,
}

// ---- Config Manager ----

pub struct ConfigManager {
    pub data: Mutex<AllConfigs>,
    config_dir: PathBuf,
}

const CURRENT_CONFIG_VERSION: u32 = 1;

impl ConfigManager {
    pub fn new() -> Self {
        let config_dir = config_dir_path();
        fs::create_dir_all(&config_dir).ok();

        let data = Self::load_or_default(&config_dir);

        Self {
            data: Mutex::new(data),
            config_dir,
        }
    }

    fn load_or_default(dir: &PathBuf) -> AllConfigs {
        let config_path = dir.join("handconsole_config.json");
        match fs::read_to_string(&config_path) {
            Ok(content) => {
                match serde_json::from_str::<AllConfigs>(&content) {
                    Ok(mut config) => {
                        // Version migration
                        if config.config_version < CURRENT_CONFIG_VERSION {
                            tracing::info!(
                                "Migrating config from v{} to v{}",
                                config.config_version,
                                CURRENT_CONFIG_VERSION
                            );
                            config.config_version = CURRENT_CONFIG_VERSION;
                        }
                        config.app.first_launch = false;
                        tracing::info!("Config loaded from {:?}", config_path);
                        config
                    }
                    Err(e) => {
                        tracing::warn!("Corrupt config file ({}), using defaults", e);
                        let mut default = AllConfigs::default();
                        default.config_version = CURRENT_CONFIG_VERSION;
                        default
                    }
                }
            }
            Err(_) => {
                tracing::info!("No existing config, creating default");
                let mut default = AllConfigs::default();
                default.config_version = CURRENT_CONFIG_VERSION;
                // Create default themes
                default.themes.themes = vec![
                    ThemeProfile::default(),
                    ThemeProfile {
                        name: "light_lab".into(),
                        colors: ThemeColors {
                            bg_primary: "#FFFFFF".into(),
                            bg_panel: "#F6F8FA".into(),
                            text_primary: "#1F2328".into(),
                            text_secondary: "#656D76".into(),
                            accent: "#0969DA".into(),
                            success: "#1A7F37".into(),
                            warning: "#9A6700".into(),
                            danger: "#CF222E".into(),
                            border: "#D0D7DE".into(),
                        },
                        font: ThemeFont::default(),
                    },
                ];
                default.themes.active_theme = "dark_lab".into();
                default
            }
        }
    }

    pub fn save(&self) -> anyhow::Result<()> {
        let config_path = self.config_dir.join("handconsole_config.json");
        let data = self.data.lock().unwrap();
        let json = serde_json::to_string_pretty(&*data)?;
        fs::write(&config_path, json)?;
        tracing::info!("Config saved");
        Ok(())
    }
}

fn config_dir_path() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .map(|p| PathBuf::from(p).join("HandConsole"))
            .unwrap_or_else(|_| PathBuf::from(".").join("config"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::config_dir()
            .map(|p| p.join("HandConsole"))
            .unwrap_or_else(|| PathBuf::from(".").join("config"))
    }
}

// ---- Tauri Commands ----

#[tauri::command]
pub fn get_all_config(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&*data).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_app_settings(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&data.app).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_app_settings(config: State<ConfigManager>, settings_json: String) -> Result<(), String> {
    let settings: AppSettings = serde_json::from_str(&settings_json).map_err(|e| e.to_string())?;
    {
        let mut data = config.data.lock().unwrap();
        data.app = settings;
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_connection_profiles(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&data.connections).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_serial_profile(config: State<ConfigManager>, profile_json: String) -> Result<(), String> {
    let profile: SerialProfile = serde_json::from_str(&profile_json).map_err(|e| e.to_string())?;
    {
        let mut data = config.data.lock().unwrap();
        data.connections.serial.retain(|p| p.name != profile.name);
        data.connections.serial.push(profile);
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_ble_profile(config: State<ConfigManager>, profile_json: String) -> Result<(), String> {
    let profile: BleProfile = serde_json::from_str(&profile_json).map_err(|e| e.to_string())?;
    {
        let mut data = config.data.lock().unwrap();
        data.connections.ble.retain(|p| p.name != profile.name);
        data.connections.ble.push(profile);
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_calibration_profiles(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&data.calibrations).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_calibration_profile(config: State<ConfigManager>, profile_json: String) -> Result<(), String> {
    let profile: CalibrationProfile = serde_json::from_str(&profile_json).map_err(|e| e.to_string())?;
    {
        let mut data = config.data.lock().unwrap();
        data.calibrations.profiles.retain(|p| p.profile_name != profile.profile_name);
        data.calibrations.profiles.push(profile);
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_active_calibration(config: State<ConfigManager>, profile_name: String) -> Result<(), String> {
    {
        let mut data = config.data.lock().unwrap();
        data.calibrations.active_profile = profile_name;
    } // Lock dropped before save
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn delete_calibration_profile(config: State<ConfigManager>, profile_name: String) -> Result<(), String> {
    {
        let mut data = config.data.lock().unwrap();
        let before = data.calibrations.profiles.len();
        data.calibrations.profiles.retain(|p| p.profile_name != profile_name);
        if data.calibrations.profiles.len() == before {
            return Err(format!("Calibration profile '{}' not found", profile_name));
        }
        if data.calibrations.active_profile == profile_name {
            data.calibrations.active_profile = String::new();
        }
    }
    config.save().map_err(|e| e.to_string())?;
    tracing::info!("Calibration profile '{}' deleted", profile_name);
    Ok(())
}

#[tauri::command]
pub fn get_themes(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&data.themes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn set_active_theme(config: State<ConfigManager>, theme_name: String) -> Result<(), String> {
    {
        let mut data = config.data.lock().unwrap();
        if data.themes.themes.iter().any(|t| t.name == theme_name) {
            data.themes.active_theme = theme_name;
        } else {
            return Err(format!("Theme '{}' not found", theme_name));
        }
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn get_workspace_layout(config: State<ConfigManager>) -> Result<String, String> {
    let data = config.data.lock().unwrap();
    serde_json::to_string(&data.layout).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn save_workspace_layout(config: State<ConfigManager>, layout_json: String) -> Result<(), String> {
    let layout: WorkspaceLayout = serde_json::from_str(&layout_json).map_err(|e| e.to_string())?;
    {
        let mut data = config.data.lock().unwrap();
        data.layout = layout;
    }
    config.save().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn reset_config(config: State<ConfigManager>) -> Result<(), String> {
    {
        let mut data = config.data.lock().unwrap();
        *data = AllConfigs::default();
        data.config_version = CURRENT_CONFIG_VERSION;
    }
    config.save().map_err(|e| e.to_string())?;
    tracing::info!("Config reset to defaults");
    Ok(())
}
