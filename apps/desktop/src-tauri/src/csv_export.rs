use crate::frame::SensorFrame;
use serde::Deserialize;
use std::fs;
use tauri::AppHandle;
use tauri_plugin_dialog::DialogExt;

#[derive(Debug, Deserialize)]
pub struct ExportOptions {
    pub utf8_bom: bool,
    pub include_metadata: bool,
}

#[tauri::command]
pub async fn export_csv(
    app_handle: AppHandle,
    frames_json: String,
    options: ExportOptions,
) -> Result<String, String> {
    let frames: Vec<SensorFrame> =
        serde_json::from_str(&frames_json).map_err(|e| format!("Invalid frame data: {}", e))?;

    if frames.is_empty() {
        return Err("No frames to export".into());
    }

    // Show save dialog
    let path = app_handle
        .dialog()
        .file()
        .add_filter("CSV Files", &["csv"])
        .set_file_name(format!(
            "handconsole_export_{}.csv",
            chrono_now_str()
        ))
        .blocking_save_file();

    let file_path = match path {
        Some(p) => p.into_path().map_err(|e| e.to_string())?,
        None => return Err("Export cancelled".into()),
    };

    let mut csv_content = String::new();

    // UTF-8 BOM
    if options.utf8_bom {
        csv_content.push('\u{FEFF}');
    }

    // Metadata header
    if options.include_metadata {
        csv_content.push_str(&format!(
            "# HandConsole CSV Export\n# Version: {}\n# Export Time: {}\n# Frame Count: {}\n# Channels: {}\n",
            env!("CARGO_PKG_VERSION"),
            chrono_now_str(),
            frames.len(),
            frames.first().map(|f| f.raw_channels.len()).unwrap_or(0),
        ));
        csv_content.push_str("#\n");
    }

    // Column headers
    let mut headers = vec![
        "timestamp_ms".to_string(),
        "frame_id".to_string(),
    ];
    let channel_count = frames.first().map(|f| f.raw_channels.len()).unwrap_or(5);
    for i in 1..=channel_count {
        headers.push(format!("raw_ch{}", i));
    }
    for i in 1..=channel_count {
        headers.push(format!("filtered_ch{}", i));
    }
    headers.extend(vec![
        "imu_roll".into(),
        "imu_pitch".into(),
        "imu_yaw".into(),
    ]);
    for i in 1..=5 {
        headers.push(format!("finger_angle_{}", i));
    }
    headers.extend(vec![
        "quality_dropped".into(),
        "quality_parse_ok".into(),
        "quality_signal_ok".into(),
    ]);
    csv_content.push_str(&headers.join(","));
    csv_content.push('\n');

    // Data rows
    for frame in &frames {
        let mut row: Vec<String> = vec![
            frame.timestamp_ms.to_string(),
            frame.frame_id.to_string(),
        ];
        for i in 0..channel_count {
            row.push(format_val(frame.raw_channels.get(i).copied()));
        }
        for i in 0..channel_count {
            row.push(format_val(frame.filtered_channels.get(i).copied()));
        }
        row.push(format!("{:.4}", frame.imu.roll));
        row.push(format!("{:.4}", frame.imu.pitch));
        row.push(format!("{:.4}", frame.imu.yaw));
        for i in 0..5 {
            row.push(format_val(frame.derived.finger_angles.get(i).copied()));
        }
        row.push(if frame.quality.dropped { "1" } else { "0" }.into());
        row.push(if frame.quality.parse_ok { "1" } else { "0" }.into());
        row.push(if frame.quality.signal_ok { "1" } else { "0" }.into());
        csv_content.push_str(&row.join(","));
        csv_content.push('\n');
    }

    fs::write(&file_path, csv_content).map_err(|e| format!("Write error: {}", e))?;

    let result_path = file_path.to_string_lossy().to_string();
    tracing::info!("CSV exported: {} ({} frames)", result_path, frames.len());
    Ok(result_path)
}

fn format_val(v: Option<f32>) -> String {
    match v {
        Some(x) if x.is_nan() => "NaN".into(),
        Some(x) => format!("{:.4}", x),
        None => "".into(),
    }
}

fn chrono_now_str() -> String {
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default();
    let secs = now.as_secs();
    // Simple date-time formatting
    let days_since_epoch = secs / 86400;
    // Approximate date calculation (good enough for filenames)
    let (y, m, d) = civil_from_days(days_since_epoch as i64 + 719468);
    let remaining = secs % 86400;
    let h = remaining / 3600;
    let min = (remaining % 3600) / 60;
    let s = remaining % 60;
    format!("{:04}-{:02}-{:02}_{:02}-{:02}-{:02}", y, m, d, h, min, s)
}

fn civil_from_days(days: i64) -> (i64, u32, u32) {
    // Algorithm from Howard Hinnant
    let z = days;
    let era = if z >= 0 { z } else { z - 146096 } / 146097;
    let doe = (z - era * 146097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m, d)
}
