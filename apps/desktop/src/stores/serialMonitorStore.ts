import { create } from "zustand";

export interface SerialLogEntry {
  timestamp_ms: number;
  direction: "rx" | "tx";
  data: number[];
  format: "ascii" | "hex" | "utf8" | "gbk";
}

interface SerialMonitorState {
  log: SerialLogEntry[];
  rxBytes: number;
  txBytes: number;
  sendHistory: string[];
  format: "ascii" | "hex" | "utf8" | "gbk";
  newline: "none" | "lf" | "crlf";
  timedSend: boolean;
  interval: number;
  showTimestamps: boolean;
  layoutMode: "combined" | "split";
  dtr: boolean;
  rts: boolean;
  addEntry: (entry: SerialLogEntry) => void;
  setStats: (rx: number, tx: number) => void;
  clear: () => void;
  addToSendHistory: (text: string) => void;
  clearSendHistory: () => void;
  setFormat: (format: "ascii" | "hex" | "utf8" | "gbk") => void;
  setNewline: (newline: "none" | "lf" | "crlf") => void;
  setTimedSend: (timedSend: boolean) => void;
  setInterval: (interval: number) => void;
  setShowTimestamps: (showTimestamps: boolean) => void;
  setLayoutMode: (layoutMode: "combined" | "split") => void;
  setDtr: (dtr: boolean) => void;
  setRts: (rts: boolean) => void;
}

const MAX_ENTRIES = 2000;
const SEND_HISTORY_KEY = "handconsole-send-history";
const PREFS_KEY = "handconsole-serial-monitor-prefs";
const MAX_HISTORY = 20;

function loadSendHistory(): string[] {
  try {
    const raw = localStorage.getItem(SEND_HISTORY_KEY);
    if (raw) return JSON.parse(raw);
  } catch { /* ignore */ }
  return [];
}

function saveSendHistory(history: string[]) {
  try {
    localStorage.setItem(SEND_HISTORY_KEY, JSON.stringify(history));
  } catch { /* ignore */ }
}

function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function savePrefs(prefs: Record<string, unknown>) {
  try {
    const merged = { ...loadPrefs(), ...prefs };
    localStorage.setItem(PREFS_KEY, JSON.stringify(merged));
  } catch {
    // ignore
  }
}

const savedPrefs = loadPrefs();

export const useSerialMonitorStore = create<SerialMonitorState>((set) => ({
  log: [],
  rxBytes: 0,
  txBytes: 0,
  sendHistory: loadSendHistory(),
  format: savedPrefs.format ?? "ascii",
  newline: savedPrefs.newline ?? "none",
  timedSend: savedPrefs.timedSend ?? false,
  interval: savedPrefs.interval ?? 1000,
  showTimestamps: savedPrefs.showTimestamps ?? true,
  layoutMode: savedPrefs.layoutMode ?? "combined",
  dtr: false,
  rts: false,
  addEntry: (entry) =>
    set((s) => ({
      log: s.log.length >= MAX_ENTRIES ? [...s.log.slice(-MAX_ENTRIES + 1), entry] : [...s.log, entry],
      rxBytes: s.rxBytes + (entry.direction === "rx" ? entry.data.length : 0),
      txBytes: s.txBytes + (entry.direction === "tx" ? entry.data.length : 0),
    })),
  setStats: (rx, tx) => set({ rxBytes: rx, txBytes: tx }),
  clear: () => set({ log: [], rxBytes: 0, txBytes: 0 }),
  addToSendHistory: (text) =>
    set((s) => {
      const next = [text, ...s.sendHistory.filter((h) => h !== text)].slice(0, MAX_HISTORY);
      saveSendHistory(next);
      return { sendHistory: next };
    }),
  clearSendHistory: () => {
    saveSendHistory([]);
    set({ sendHistory: [] });
  },
  setFormat: (format) => {
    savePrefs({ format });
    set({ format });
  },
  setNewline: (newline) => {
    savePrefs({ newline });
    set({ newline });
  },
  setTimedSend: (timedSend) => {
    savePrefs({ timedSend });
    set({ timedSend });
  },
  setInterval: (interval) => {
    savePrefs({ interval });
    set({ interval });
  },
  setShowTimestamps: (showTimestamps) => {
    savePrefs({ showTimestamps });
    set({ showTimestamps });
  },
  setLayoutMode: (layoutMode) => {
    savePrefs({ layoutMode });
    set({ layoutMode });
  },
  setDtr: (dtr) => set({ dtr }),
  setRts: (rts) => set({ rts }),
}));
