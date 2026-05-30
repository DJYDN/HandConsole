use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogFileInfo {
    pub name: String,
    pub size_bytes: u64,
    pub modified: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogEntry {
    pub line: String,
    pub level: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LogPage {
    pub entries: Vec<LogEntry>,
    pub total_lines: usize,
    pub file_size_bytes: u64,
}

fn app_log_dir() -> PathBuf {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .ok()
            .map(|p| PathBuf::from(p).join("HandConsole").join("logs"))
            .unwrap_or_else(|| PathBuf::from(".").join("logs"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::data_dir()
            .map(|p| p.join("HandConsole").join("logs"))
            .unwrap_or_else(|| PathBuf::from(".").join("logs"))
    }
}

#[tauri::command]
pub fn get_log_files() -> Result<String, String> {
    let log_dir = app_log_dir();
    let mut files = Vec::new();

    if let Ok(entries) = fs::read_dir(&log_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            // Logger creates files like "handconsole.2026-05-08" (no extension)
            let is_log = path.extension().map(|s| s == "log").unwrap_or(false)
                || path.file_name()
                    .and_then(|s| s.to_str())
                    .map(|s| s.starts_with("handconsole"))
                    .unwrap_or(false);
            if is_log {
                if let Ok(metadata) = path.metadata() {
                    let modified = metadata
                        .modified()
                        .ok()
                        .map(|t| {
                            let dur = t
                                .duration_since(std::time::UNIX_EPOCH)
                                .unwrap_or_default();
                            let secs = dur.as_secs();
                            format_unix_timestamp(secs)
                        })
                        .unwrap_or_default();

                    files.push(LogFileInfo {
                        name: path
                            .file_name()
                            .and_then(|s| s.to_str())
                            .unwrap_or("")
                            .to_string(),
                        size_bytes: metadata.len(),
                        modified,
                    });
                }
            }
        }
    }

    // Sort newest first
    files.sort_by(|a, b| b.modified.cmp(&a.modified));

    serde_json::to_string(&files).map_err(|e| e.to_string())
}

fn safe_path_join(base: &PathBuf, name: &str) -> Result<PathBuf, String> {
    let candidate = base.join(name);
    let canonical = candidate
        .canonicalize()
        .map_err(|_| format!("Invalid path: {}", name))?;
    let base_canonical = base
        .canonicalize()
        .map_err(|_| "Log directory unavailable".to_string())?;
    if canonical.starts_with(&base_canonical) {
        Ok(canonical)
    } else {
        Err("Path traversal detected".to_string())
    }
}

#[tauri::command]
pub fn read_log_file(
    filename: String,
    level_filter: Option<String>,
    search_query: Option<String>,
    offset: Option<usize>,
    limit: Option<usize>,
    newest_first: Option<bool>,
) -> Result<String, String> {
    let log_dir = app_log_dir();
    let path = safe_path_join(&log_dir, &filename)?;

    let content = fs::read_to_string(&path).map_err(|e| format!("Failed to read log: {}", e))?;
    let total_lines = content.lines().count();
    let file_size_bytes = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);

    let level_filter = level_filter
        .as_deref()
        .filter(|s| !s.is_empty())
        .map(|s| s.to_uppercase());
    let search_query = search_query.filter(|s| !s.is_empty());

    let mut entries: Vec<LogEntry> = content
        .lines()
        .filter(|line| {
            if let Some(ref level) = level_filter {
                let line_level = extract_level(line);
                if !matches_level(&line_level, level) {
                    return false;
                }
            }
            if let Some(ref query) = search_query {
                if !line.to_lowercase().contains(&query.to_lowercase()) {
                    return false;
                }
            }
            true
        })
        .map(|line| LogEntry {
            line: line.to_string(),
            level: extract_level(line),
        })
        .collect();

    // Reverse so newest entries appear first
    if newest_first.unwrap_or(true) {
        entries.reverse();
    }

    // Apply pagination
    let offset = offset.unwrap_or(0);
    let limit = limit.unwrap_or(usize::MAX);
    if offset > 0 || limit < entries.len() {
        entries = entries.into_iter().skip(offset).take(limit).collect();
    }

    let page = LogPage {
        entries,
        total_lines,
        file_size_bytes,
    };

    serde_json::to_string(&page).map_err(|e| e.to_string())
}

fn extract_level(line: &str) -> String {
    // Tracing format: "2026-05-08T10:30:00.123 INFO module: ..."
    for token in ["TRACE", "DEBUG", "INFO", "WARN", "ERROR"] {
        if line.contains(token) {
            return token.to_string();
        }
    }
    "UNKNOWN".to_string()
}

fn matches_level(line_level: &str, filter: &str) -> bool {
    match filter.as_ref() {
        "ERROR" => line_level == "ERROR",
        "WARN" => line_level == "WARN" || line_level == "ERROR",
        "INFO" => line_level == "INFO" || line_level == "WARN" || line_level == "ERROR",
        "DEBUG" => true,
        "TRACE" => true,
        _ => true,
    }
}

fn format_unix_timestamp(secs: u64) -> String {
    // Simple YYYY-MM-DD HH:MM format
    let days = secs / 86400;
    let time_secs = secs % 86400;
    let hours = time_secs / 3600;
    let minutes = (time_secs % 3600) / 60;

    // Approximate year/month/day from Unix epoch
    let mut y = 1970i64;
    let mut remaining = days as i64;
    loop {
        let days_in_year = if is_leap(y) { 366 } else { 365 };
        if remaining < days_in_year {
            break;
        }
        remaining -= days_in_year;
        y += 1;
    }
    let months_days: &[(i64, i64)] = if is_leap(y) {
        &[(31, 1), (29, 2), (31, 3), (30, 4), (31, 5), (30, 6),
          (31, 7), (31, 8), (30, 9), (31, 10), (30, 11), (31, 12)]
    } else {
        &[(31, 1), (28, 2), (31, 3), (30, 4), (31, 5), (30, 6),
          (31, 7), (31, 8), (30, 9), (31, 10), (30, 11), (31, 12)]
    };
    let mut month = 1;
    for &(days_in_m, m) in months_days {
        if remaining < days_in_m {
            month = m;
            break;
        }
        remaining -= days_in_m;
        month = m;
    }
    format!(
        "{:04}-{:02}-{:02} {:02}:{:02}",
        y,
        month,
        remaining + 1,
        hours,
        minutes
    )
}

fn is_leap(year: i64) -> bool {
    (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}
