import { useEffect, useState, useRef, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useToastStore } from "../stores/toastStore";
import "./Logs.css";

interface LogFileInfo {
  name: string;
  size_bytes: number;
  modified: string;
}

interface LogEntry {
  line: string;
  level: string;
}

interface LogPage {
  entries: LogEntry[];
  total_lines: number;
  file_size_bytes: number;
}

const LEVELS = ["TRACE", "DEBUG", "INFO", "WARN", "ERROR"];

const LEVEL_CLASS: Record<string, string> = {
  TRACE: "lvl-trace",
  DEBUG: "lvl-debug",
  INFO: "lvl-info",
  WARN: "lvl-warn",
  ERROR: "lvl-error",
};

export default function Logs() {
  const [logFiles, setLogFiles] = useState<LogFileInfo[]>([]);
  const [selectedFile, setSelectedFile] = useState<string>("");
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [totalLines, setTotalLines] = useState(0);
  const [fileSize, setFileSize] = useState(0);
  const [levelFilter, setLevelFilter] = useState<string>("");
  const [search, setSearch] = useState("");
  const [autoTail, setAutoTail] = useState(false);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pageOffset, setPageOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const PAGE_SIZE = 2000;

  // Auto-scroll to top (newest entries) when auto-tail is on
  useEffect(() => {
    if (autoTail && listRef.current) {
      listRef.current.scrollTop = 0;
    }
  }, [entries, autoTail]);

  const loadLogFiles = useCallback(async () => {
    const raw: string = await invoke("get_log_files");
    return JSON.parse(raw) as LogFileInfo[];
  }, []);

  useEffect(() => {
    let active = true;

    void loadLogFiles()
      .then((files) => {
        if (!active) return;
        setLogFiles(files);
        if (files.length > 0 && !selectedFile) {
          setSelectedFile(files[0].name);
        }
      })
      .catch(() => {
        // Backend not available
      });

    return () => {
      active = false;
    };
  }, [loadLogFiles, selectedFile]);

  const loadLogContent = useCallback(async (append = false, offsetOverride?: number) => {
    if (!selectedFile) return;
    setLoading(true);
    try {
      const offset = append ? (offsetOverride ?? pageOffset) : 0;
      const raw: string = await invoke("read_log_file", {
        filename: selectedFile,
        levelFilter: levelFilter || null,
        searchQuery: search || null,
        offset,
        limit: PAGE_SIZE,
        newestFirst: true,
      });
      const page: LogPage = JSON.parse(raw);
      if (append) {
        setEntries((prev) => [...prev, ...page.entries]);
      } else {
        setEntries(page.entries);
      }
      setTotalLines(page.total_lines);
      setFileSize(page.file_size_bytes);
      setHasMore(page.entries.length >= PAGE_SIZE);
      if (!append) {
        setPageOffset(0);
      }
    } catch (e) {
      console.error("Failed to read log file:", e);
    } finally {
      setLoading(false);
    }
  }, [selectedFile, levelFilter, search, pageOffset]);

  const loadMore = () => {
    const nextOffset = pageOffset + PAGE_SIZE;
    setPageOffset(nextOffset);
    void loadLogContent(true, nextOffset);
  };

  useEffect(() => {
    if (!selectedFile) return;
    let active = true;

    const reload = async () => {
      setLoading(true);
      try {
        const raw: string = await invoke("read_log_file", {
          filename: selectedFile,
          levelFilter: levelFilter || null,
          searchQuery: search || null,
          offset: 0,
          limit: PAGE_SIZE,
          newestFirst: true,
        });
        if (!active) return;
        const page: LogPage = JSON.parse(raw);
        setEntries(page.entries);
        setTotalLines(page.total_lines);
        setFileSize(page.file_size_bytes);
        setHasMore(page.entries.length >= PAGE_SIZE);
        setPageOffset(0);
      } catch (e) {
        if (active) {
          console.error("Failed to read log file:", e);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    void reload();
    return () => {
      active = false;
    };
  }, [selectedFile, levelFilter, search]);

  const addToast = useToastStore((s) => s.addToast);

  const handleExport = async () => {
    setExporting(true);
    try {
      const path: string = await invoke("export_diagnostics_package");
      addToast(`Diagnostics exported: ${path}`, "success", 5000);
    } catch (e) {
      addToast(`Export failed: ${e}`, "error", 5000);
    } finally {
      setExporting(false);
    }
  };

  // Convert UTC ISO timestamp to Beijing time in a log line
  const toBeijingTime = (line: string): string => {
    // Match pattern: "2026-05-08T12:18:44.131666Z"
    return line.replace(
      /(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})\.\d+Z/,
      (_, iso) => {
        try {
          const d = new Date(iso + "Z");
          return d.toLocaleString("zh-CN", {
            timeZone: "Asia/Shanghai",
            year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
            hour12: false,
          });
        } catch {
          return iso;
        }
      }
    );
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="page logs-page">
      {/* Row 1: File selector + actions */}
      <div className="logs-toolbar-row">
        <div className="logs-file-select">
          <label>Log File:</label>
          <select
            value={selectedFile}
            onChange={(e) => setSelectedFile(e.target.value)}
          >
            {logFiles.map((f) => (
              <option key={f.name} value={f.name}>
                {f.name} ({formatFileSize(f.size_bytes)})
              </option>
            ))}
          </select>
          {selectedFile && (
            <span className="logs-file-info">
              {totalLines} lines · {formatFileSize(fileSize)}
            </span>
          )}
        </div>

        <div className="logs-actions">
          <button className="btn btn-sm" onClick={() => { setPageOffset(0); loadLogContent(false); }}>
            Refresh
          </button>
          <button
            className="btn btn-sm"
            onClick={handleExport}
            disabled={exporting}
          >
            {exporting ? "Exporting..." : "Export Diagnostics"}
          </button>
        </div>
      </div>

      {/* Row 2: Level filters + search + auto-tail */}
      <div className="logs-toolbar-row">
        <div className="logs-filters">
          {LEVELS.map((level) => (
            <button
              key={level}
              className={`logs-level-btn ${LEVEL_CLASS[level]} ${
                levelFilter === level ? "active" : ""
              }`}
              onClick={() =>
                setLevelFilter(levelFilter === level ? "" : level)
              }
            >
              {level}
            </button>
          ))}
          <input
            type="text"
            className="logs-search"
            placeholder="Search..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <label className="logs-tail-label">
            <input
              type="checkbox"
              checked={autoTail}
              onChange={(e) => setAutoTail(e.target.checked)}
            />
            Auto-tail
          </label>
        </div>
      </div>

      {/* Log entries */}
      <div ref={listRef} className="logs-list">
        {loading ? (
          <div className="logs-loading">Loading...</div>
        ) : entries.length === 0 ? (
          <div className="logs-empty">
            {selectedFile
              ? "No matching log entries."
              : "No log files available."}
          </div>
        ) : (
          <>
          {entries.map((entry, i) => (
            <div
              key={i}
              className={`logs-entry logs-level-${entry.level.toLowerCase()}`}
            >
              <span className="logs-level-badge">{entry.level}</span>
              <span className="logs-line">{toBeijingTime(entry.line)}</span>
            </div>
          ))}
          {hasMore && !loading && (
            <div style={{ textAlign: "center", padding: 12 }}>
              <button className="btn btn-sm" onClick={loadMore}>
                Load more ({Math.max(0, totalLines - entries.length)} remaining)
              </button>
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );
}
