use std::fs;
use std::path::PathBuf;
use tracing_appender::rolling::{RollingFileAppender, Rotation};
use tracing_subscriber::filter::EnvFilter;
use tracing_subscriber::fmt::format::FmtSpan;
use tracing_subscriber::layer::SubscriberExt;
use tracing_subscriber::util::SubscriberInitExt;

fn app_log_dir() -> PathBuf {
    let mut dir = dirs_next().unwrap_or_else(|| PathBuf::from("."));
    dir.push("logs");
    fs::create_dir_all(&dir).ok();
    dir
}

fn cleanup_old_logs(dir: &PathBuf, max_days: u64) {
    let now = std::time::SystemTime::now();
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|s| s.to_str()) == Some("log") {
                if let Ok(metadata) = path.metadata() {
                    if let Ok(modified) = metadata.modified() {
                        if let Ok(dur) = now.duration_since(modified) {
                            if dur.as_secs() > max_days * 86400 {
                                fs::remove_file(&path).ok();
                            }
                        }
                    }
                }
            }
        }
    }
}

pub fn init() {
    let log_dir = app_log_dir();
    cleanup_old_logs(&log_dir, 7);

    let file_appender = RollingFileAppender::new(
        Rotation::DAILY,
        log_dir,
        "handconsole",
    );

    let env_filter = EnvFilter::try_from_default_env()
        .unwrap_or_else(|_| EnvFilter::new("info"));

    let file_layer = tracing_subscriber::fmt::layer()
        .with_ansi(false)
        .with_target(true)
        .with_span_events(FmtSpan::CLOSE)
        .with_writer(file_appender);

    let stdout_layer = tracing_subscriber::fmt::layer()
        .with_ansi(true)
        .with_target(true)
        .with_span_events(FmtSpan::CLOSE);

    tracing_subscriber::registry()
        .with(env_filter)
        .with(stdout_layer)
        .with(file_layer)
        .init();
}

fn dirs_next() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var("APPDATA")
            .ok()
            .map(|p| PathBuf::from(p).join("HandConsole"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        dirs::data_dir().map(|p| p.join("HandConsole"))
    }
}
