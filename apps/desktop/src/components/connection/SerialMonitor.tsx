import { useEffect, useRef, useState, useCallback } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { useSerialMonitorStore, type SerialLogEntry } from "../../stores/serialMonitorStore";
import { useT } from "../../i18n/useT";
import "./SerialMonitor.css";

interface RxEvent {
  timestamp_ms: number;
  data: number[];
}

type FormatMode = "ascii" | "hex" | "utf8" | "gbk";
type NewlineMode = "none" | "lf" | "crlf";

let utf8Decoder = new TextDecoder("utf-8");
let lastFormat: FormatMode | null = null;
const UTF8_STREAM_OPTIONS: TextDecodeOptions = { stream: true };

function formatData(data: number[], mode: FormatMode): string {
  if (mode !== lastFormat) {
    utf8Decoder = new TextDecoder("utf-8");
    lastFormat = mode;
  }
  switch (mode) {
    case "hex":
      return data.map((b) => b.toString(16).padStart(2, "0")).join(" ");
    case "utf8":
      return utf8Decoder.decode(new Uint8Array(data), UTF8_STREAM_OPTIONS);
    case "gbk":
      return new TextDecoder("gbk").decode(new Uint8Array(data));
    case "ascii":
    default:
      return data.map((b) => (b >= 32 && b <= 126 ? String.fromCharCode(b) : ".")).join("");
  }
}

function formatTimestamp(ms: number): string {
  const d = new Date(ms);
  return d.toLocaleTimeString() + "." + String(d.getMilliseconds()).padStart(3, "0");
}

export default function SerialMonitor() {
  const t = useT();
  const {
    log,
    rxBytes,
    txBytes,
    addEntry,
    clear,
    sendHistory,
    addToSendHistory,
    format,
    setFormat,
    newline,
    setNewline,
    timedSend,
    setTimedSend,
    interval,
    setInterval,
    dtr,
    setDtr,
    rts,
    setRts,
    showTimestamps,
    setShowTimestamps,
    layoutMode,
    setLayoutMode,
  } = useSerialMonitorStore();
  const [input, setInput] = useState("");
  const outputRef = useRef<HTMLDivElement>(null);
  const rxOutputRef = useRef<HTMLDivElement>(null);
  const txOutputRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);

  // Subscribe to RX events
  useEffect(() => {
    const unlisten = listen<RxEvent>("serial/rx", (event) => {
      addEntry({
        timestamp_ms: event.payload.timestamp_ms,
        direction: "rx",
        data: event.payload.data,
        format,
      });
    });
    return () => {
      unlisten.then((f) => f());
    };
  }, [addEntry, format]);

  // Auto-scroll output (combined mode)
  useEffect(() => {
    if (layoutMode === "combined") {
      const el = outputRef.current;
      if (el) el.scrollTop = el.scrollHeight;
    }
  }, [log, layoutMode]);

  // Auto-scroll split panels
  useEffect(() => {
    if (layoutMode === "split") {
      rxOutputRef.current?.scrollTo(0, rxOutputRef.current.scrollHeight);
      txOutputRef.current?.scrollTo(0, txOutputRef.current.scrollHeight);
    }
  }, [log, layoutMode]);

  const encodeInput = useCallback(
    (text: string): number[] => {
      switch (format) {
        case "hex": {
          const hex = text.replace(/\s+/g, "");
          const bytes: number[] = [];
          for (let i = 0; i < hex.length; i += 2) {
            const b = parseInt(hex.substring(i, i + 2), 16);
            if (!isNaN(b)) bytes.push(b);
          }
          return bytes;
        }
        case "utf8":
          return Array.from(new TextEncoder().encode(text));
        case "ascii":
        default:
          return text.split("").map((c) => c.charCodeAt(0) & 0xff);
      }
    },
    [format]
  );

  const doSend = useCallback(() => {
    const text = input.trim();
    if (!text) return;

    const data = [...encodeInput(text)];
    if (newline === "lf") data.push(0x0a);
    else if (newline === "crlf") data.push(0x0d, 0x0a);

    invoke("serial_write", { data })
      .then(() => {
        setSendError(null);
        const ts = Date.now();
        addEntry({ timestamp_ms: ts, direction: "tx", data, format });
        addToSendHistory(text);
      })
      .catch((e) => {
        console.error("Send error:", e);
        setSendError(String(e));
      });
  }, [addEntry, addToSendHistory, encodeInput, format, input, newline]);

  // Timed send
  useEffect(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (timedSend && input.trim()) {
      timerRef.current = window.setInterval(() => {
        doSend();
      }, Math.max(100, interval));
    }
    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
  }, [timedSend, interval, input, doSend]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      doSend();
    }
  };

  const renderEntry = (entry: SerialLogEntry, i: number) => (
    <div key={i} className={`monitor-line ${entry.direction}`}>
      {showTimestamps && (
        <span className="monitor-time">{formatTimestamp(entry.timestamp_ms)}</span>
      )}
      <span className={`monitor-dir ${entry.direction}`}>
        {entry.direction === "rx" ? "←" : "→"}
      </span>
      <span className="monitor-data">{formatData(entry.data, format)}</span>
    </div>
  );

  const handleClear = () => {
    clear();
  };

  const handleDtrToggle = async () => {
    try {
      await invoke("serial_set_dtr", { state: !dtr });
      setDtr(!dtr);
    } catch (e) {
      console.error("DTR error:", e);
    }
  };

  const handleRtsToggle = async () => {
    try {
      await invoke("serial_set_rts", { state: !rts });
      setRts(!rts);
    } catch (e) {
      console.error("RTS error:", e);
    }
  };

  return (
    <div className="serial-monitor">
      <div className="monitor-toolbar">
        <div className="toolbar-group">
          <label>
            {t("serial_monitor.format")}:
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as FormatMode)}
            >
              <option value="ascii">{t("serial_monitor.ascii")}</option>
              <option value="hex">{t("serial_monitor.hex")}</option>
              <option value="utf8">{t("serial_monitor.utf8")}</option>
              <option value="gbk">GBK</option>
            </select>
          </label>
        </div>
        <div className="toolbar-group">
          <label>
            <input
              type="checkbox"
              checked={showTimestamps}
              onChange={(e) => setShowTimestamps(e.target.checked)}
            />
            {t("serial_monitor.show_timestamps")}
          </label>
        </div>
        <div className="toolbar-group">
          <label>
            {t("serial_monitor.layout")}:
            <select
              value={layoutMode}
              onChange={(e) => setLayoutMode(e.target.value as "combined" | "split")}
            >
              <option value="combined">{t("serial_monitor.combined")}</option>
              <option value="split">{t("serial_monitor.split")}</option>
            </select>
          </label>
        </div>
        <div className="toolbar-group">
          <button
            className={`btn btn-sm ${dtr ? "btn-active" : ""}`}
            onClick={handleDtrToggle}
            title="Data Terminal Ready"
          >
            {t("serial_monitor.dtr")}
          </button>
          <button
            className={`btn btn-sm ${rts ? "btn-active" : ""}`}
            onClick={handleRtsToggle}
            title="Request To Send"
          >
            {t("serial_monitor.rts")}
          </button>
        </div>
        <div className="toolbar-group stats">
          <span className="stat rx">{t("serial_monitor.rx_bytes")}: {rxBytes.toLocaleString()}</span>
          <span className="stat tx">{t("serial_monitor.tx_bytes")}: {txBytes.toLocaleString()}</span>
        </div>
        <div className="toolbar-group">
          <button className="btn btn-sm btn-danger" onClick={handleClear}>
            {t("serial_monitor.clear_output")}
          </button>
        </div>
      </div>

      {layoutMode === "combined" ? (
        <div className="monitor-output" ref={outputRef}>
          {log.length === 0 ? (
            <div className="monitor-empty">{t("serial_monitor.no_data")}</div>
          ) : (
            log.map(renderEntry)
          )}
        </div>
      ) : (
        <div className="monitor-output-split">
          <div className="monitor-output-panel">
            <div className="panel-header">RX</div>
            <div className="panel-body" ref={rxOutputRef}>
              {log.filter((e) => e.direction === "rx").length === 0 ? (
                <div className="monitor-empty">{t("serial_monitor.no_data")}</div>
              ) : (
                log.filter((e) => e.direction === "rx").map(renderEntry)
              )}
            </div>
          </div>
          <div className="monitor-output-panel">
            <div className="panel-header">TX</div>
            <div className="panel-body" ref={txOutputRef}>
              {log.filter((e) => e.direction === "tx").length === 0 ? (
                <div className="monitor-empty">{t("serial_monitor.no_data")}</div>
              ) : (
                log.filter((e) => e.direction === "tx").map(renderEntry)
              )}
            </div>
          </div>
        </div>
      )}
      {sendError && (
        <div className="monitor-error">{sendError}</div>
      )}

      <div className="monitor-input-area">
        <div className="input-row">
          <input
            type="text"
            className="monitor-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t("serial_monitor.enter_cmd")}
            list="send-history"
          />
          <datalist id="send-history">
            {sendHistory.map((h, i) => (
              <option key={i} value={h} />
            ))}
          </datalist>
          <button className="btn btn-sm" onClick={doSend}>
            {t("serial_monitor.send")}
          </button>
          <button className="btn btn-sm" onClick={() => setInput("")}>
            {t("serial_monitor.clear")}
          </button>
        </div>
        <div className="input-options">
          <label>
            {t("serial_monitor.append_nl")}:
            <select
              value={newline}
              onChange={(e) => setNewline(e.target.value as NewlineMode)}
            >
              <option value="none">{t("serial_monitor.no_newline")}</option>
              <option value="lf">{t("serial_monitor.append_nl")}</option>
              <option value="crlf">{t("serial_monitor.append_crlf")}</option>
            </select>
          </label>
          <label className="timed-label">
            <input
              type="checkbox"
              checked={timedSend}
              onChange={(e) => setTimedSend(e.target.checked)}
            />
            {t("serial_monitor.timed_send")}
          </label>
          {timedSend && (
            <label>
              {t("serial_monitor.interval_ms")}:
              <input
                type="number"
                className="interval-input"
                value={interval}
                min={100}
                step={100}
                onChange={(e) => setInterval(Number(e.target.value))}
              />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
