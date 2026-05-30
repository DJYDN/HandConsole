use crate::config::ConfigManager;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use tauri::State;
use zip::write::FileOptions;
use zip::ZipWriter;

fn app_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .ok()
            .map(|p| PathBuf::from(p).join("HandConsole"))
            .unwrap_or_else(|| PathBuf::from("."))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::data_dir()
            .map(|p| p.join("HandConsole"))
            .unwrap_or_else(|| PathBuf::from("."))
    }
}

fn app_log_dir() -> PathBuf {
    app_dir().join("logs")
}

#[tauri::command]
pub fn export_diagnostics_package(_config: State<ConfigManager>) -> Result<String, String> {
    let export_dir = app_dir().join("diagnostics");
    fs::create_dir_all(&export_dir).map_err(|e| format!("Cannot create diagnostics dir: {}", e))?;

    let timestamp = chrono_now_str();
    let zip_path = export_dir.join(format!("diag_{}.zip", timestamp));

    let file = fs::File::create(&zip_path).map_err(|e| format!("Cannot create zip: {}", e))?;
    let mut zip = ZipWriter::new(file);
    let options = FileOptions::default()
        .compression_method(zip::CompressionMethod::Deflated)
        .unix_permissions(0o644);

    // Add config file
    let config_path = app_dir().join("handconsole_config.json");
    if config_path.exists() {
        let config_content =
            fs::read_to_string(&config_path).unwrap_or_else(|_| "{}".to_string());
        zip.start_file("handconsole_config.json", options)
            .map_err(|e| format!("Zip write error: {}", e))?;
        zip.write_all(config_content.as_bytes())
            .map_err(|e| format!("Zip write error: {}", e))?;
    }

    // Add app version info
    let app_info = serde_json::json!({
        "app_name": "HandConsole",
        "version": env!("CARGO_PKG_VERSION"),
        "exported_at": timestamp,
    });
    zip.start_file("app_info.json", options)
        .map_err(|e| format!("Zip write error: {}", e))?;
    zip.write_all(app_info.to_string().as_bytes())
        .map_err(|e| format!("Zip write error: {}", e))?;

    // Add up to 3 most recent log files
    let mut log_files: Vec<PathBuf> = Vec::new();
    if let Ok(entries) = fs::read_dir(app_log_dir()) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("log") {
                log_files.push(path);
            }
        }
    }
    log_files.sort_by(|a, b| {
        b.metadata()
            .and_then(|m| m.modified())
            .unwrap_or(std::time::SystemTime::UNIX_EPOCH)
            .cmp(
                &a.metadata()
                    .and_then(|m| m.modified())
                    .unwrap_or(std::time::SystemTime::UNIX_EPOCH),
            )
    });

    for log_path in log_files.iter().take(3) {
        let log_name = log_path
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("unknown.log");
        if let Ok(content) = fs::read_to_string(log_path) {
            zip.start_file(format!("logs/{}", log_name), options)
                .map_err(|e| format!("Zip write error: {}", e))?;
            zip.write_all(content.as_bytes())
                .map_err(|e| format!("Zip write error: {}", e))?;
        }
    }

    zip.finish().map_err(|e| format!("Zip finalize error: {}", e))?;

    let result = zip_path.to_string_lossy().to_string();
    tracing::info!("Diagnostics package exported to {}", result);
    Ok(result)
}

fn chrono_now_str() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    let days = secs / 86400;
    let time_secs = secs % 86400;
    let hours = time_secs / 3600;
    let minutes = (time_secs % 3600) / 60;
    let seconds = time_secs % 60;

    // Approximate date from Unix epoch
    let mut y = 1970i64;
    let mut remaining = days as i64;
    loop {
        let days_in_year = if (y % 4 == 0 && y % 100 != 0) || y % 400 == 0 {
            366
        } else {
            365
        };
        if remaining < days_in_year {
            break;
        }
        remaining -= days_in_year;
        y += 1;
    }
    let leap = (y % 4 == 0 && y % 100 != 0) || y % 400 == 0;
    let months_days: &[(i64, i64)] = if leap {
        &[
            (31, 1), (29, 2), (31, 3), (30, 4), (31, 5), (30, 6), (31, 7), (31, 8), (30, 9),
            (31, 10), (30, 11), (31, 12),
        ]
    } else {
        &[
            (31, 1), (28, 2), (31, 3), (30, 4), (31, 5), (30, 6), (31, 7), (31, 8), (30, 9),
            (31, 10), (30, 11), (31, 12),
        ]
    };
    let mut month = 1;
    let mut day = remaining + 1;
    for &(days_in_m, m) in months_days {
        if day <= days_in_m {
            month = m;
            break;
        }
        day -= days_in_m;
        month = m;
    }

    format!(
        "{:04}{:02}{:02}_{:02}{:02}{:02}",
        y, month, day, hours, minutes, seconds
    )
}
