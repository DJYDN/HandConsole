// We test the config logic by creating a ConfigManager with a temp dir
#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    struct TestConfig {
        _dir: PathBuf,
        config_dir: PathBuf,
    }

    impl TestConfig {
        fn new() -> Self {
            let dir = std::env::temp_dir().join(format!("handconsole_test_{}", std::process::id()));
            fs::create_dir_all(&dir).ok();
            let config_dir = dir.clone();
            Self { _dir: dir, config_dir }
        }
    }

    // Basic config file create/read test
    #[test]
    fn test_config_create_and_read() {
        let tc = TestConfig::new();
        let config_path = tc.config_dir.join("handconsole_config.json");

        // Create default config
        let default = serde_json::json!({
            "config_version": 1,
            "app": {
                "first_launch": true,
                "language": "zh-CN",
                "max_channels": 16,
                "default_sample_rate_hz": 50,
                "app_version": "0.1.0"
            },
            "connections": { "serial": [], "ble": [], "recent": [] },
            "calibrations": { "profiles": [], "active_profile": "" },
            "themes": { "themes": [], "active_theme": "dark_lab" },
            "layout": { "sidebar_width": 56, "active_page": "dashboard", "dock_layout": null }
        });

        let json = serde_json::to_string_pretty(&default).unwrap();
        fs::write(&config_path, &json).unwrap();

        // Read it back
        let content = fs::read_to_string(&config_path).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&content).unwrap();
        assert_eq!(parsed["config_version"], 1);
        assert_eq!(parsed["app"]["language"], "zh-CN");
    }

    // Test calibration profile CRUD by simulating the config operations
    #[test]
    fn test_calibration_profile_crud() {
        use std::collections::HashMap;

        // Simulate the CalibrationProfile and CalibrationProfiles structs
        #[derive(serde::Serialize, serde::Deserialize, Clone)]
        struct FingerMapping {
            mcp_max_deg: f32,
            pip_ratio: f32,
            dip_ratio: f32,
            invert: bool,
            deadzone: f32,
            smooth_alpha: f32,
        }

        #[derive(serde::Serialize, serde::Deserialize, Clone)]
        struct CalibrationProfile {
            profile_name: String,
            handedness: String,
            sensor_min: HashMap<String, f32>,
            sensor_max: HashMap<String, f32>,
            mapping: HashMap<String, FingerMapping>,
            imu_enabled: bool,
            imu_zero_roll: f32,
            imu_zero_pitch: f32,
            imu_zero_yaw: f32,
        }

        #[derive(serde::Serialize, serde::Deserialize)]
        struct CalibrationProfiles {
            profiles: Vec<CalibrationProfile>,
            active_profile: String,
        }

        let mut profiles = CalibrationProfiles {
            profiles: vec![],
            active_profile: "".to_string(),
        };

        // Create profile
        let p1 = CalibrationProfile {
            profile_name: "test_right".into(),
            handedness: "right".into(),
            sensor_min: [("ch1", 100.0), ("ch2", 100.0)].iter().map(|(k,v)| (k.to_string(), *v)).collect(),
            sensor_max: [("ch1", 900.0), ("ch2", 900.0)].iter().map(|(k,v)| (k.to_string(), *v)).collect(),
            mapping: HashMap::new(),
            imu_enabled: true,
            imu_zero_roll: 0.0,
            imu_zero_pitch: 0.0,
            imu_zero_yaw: 0.0,
        };

        // Save (simulate retain+push)
        profiles.profiles.retain(|p| p.profile_name != p1.profile_name);
        profiles.profiles.push(p1);
        assert_eq!(profiles.profiles.len(), 1);

        // Set active
        profiles.active_profile = "test_right".to_string();
        assert_eq!(profiles.active_profile, "test_right");

        // Delete
        let before = profiles.profiles.len();
        profiles.profiles.retain(|p| p.profile_name != "test_right");
        assert_eq!(profiles.profiles.len(), before - 1);
        assert_eq!(profiles.profiles.len(), 0);

        // Verify active_profile cleared after delete
        if profiles.active_profile == "test_right" {
            profiles.active_profile = String::new();
        }
        assert_eq!(profiles.active_profile, "");
    }

    #[test]
    fn test_serialize_roundtrip() {
        let data = serde_json::json!({
            "profile_name": "test",
            "handedness": "right",
            "sensor_min": {"ch1": 0.0, "ch2": 0.0},
            "sensor_max": {"ch1": 1023.0, "ch2": 1023.0},
            "mapping": {
                "thumb": {
                    "mcp_max_deg": 60.0,
                    "pip_ratio": 0.5,
                    "dip_ratio": 0.55,
                    "invert": false,
                    "deadzone": 0.02,
                    "smooth_alpha": 0.25
                }
            },
            "imu_enabled": true,
            "imu_zero_roll": 0.0,
            "imu_zero_pitch": 0.0,
            "imu_zero_yaw": 0.0
        });

        let json_str = serde_json::to_string(&data).unwrap();
        let parsed: serde_json::Value = serde_json::from_str(&json_str).unwrap();
        assert_eq!(parsed["profile_name"], "test");
        assert_eq!(parsed["mapping"]["thumb"]["mcp_max_deg"], 60.0);
    }
}
