import { create } from "zustand";

interface SettingsState {
  theme: "dark" | "light";
  language: "en" | "zh";
  activePage: string;
  fontSize: "sm" | "md" | "lg";
  chartTimeWindow: number;
  bufferSize: number;
  autoReconnect: boolean;

  setTheme: (theme: "dark" | "light") => void;
  setLanguage: (language: "en" | "zh") => void;
  setActivePage: (page: string) => void;
  setFontSize: (size: "sm" | "md" | "lg") => void;
  setChartTimeWindow: (sec: number) => void;
  setBufferSize: (size: number) => void;
  setAutoReconnect: (on: boolean) => void;
}

const STORAGE_KEY = "handconsole-settings";

function loadFromStorage(): Partial<SettingsState> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveToStorage(state: Partial<SettingsState>) {
  try {
    const existing = loadFromStorage();
    const merged = { ...existing, ...state };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  } catch {
    // localStorage unavailable — silent
  }
}

const saved = loadFromStorage();

// Apply saved theme/font-size on module load
if (saved.theme) document.documentElement.setAttribute("data-theme", saved.theme);
if (saved.fontSize) document.documentElement.setAttribute("data-font-size", saved.fontSize);

export const useSettingsStore = create<SettingsState>((set) => ({
  theme: saved.theme ?? "dark",
  language: saved.language ?? "zh",
  activePage: "dashboard",
  fontSize: saved.fontSize ?? "md",
  chartTimeWindow: saved.chartTimeWindow ?? 10,
  bufferSize: saved.bufferSize ?? 500,
  autoReconnect: saved.autoReconnect ?? true,

  setTheme: (theme) => {
    set({ theme });
    saveToStorage({ theme });
    document.documentElement.setAttribute("data-theme", theme);
  },

  setLanguage: (language) => {
    set({ language });
    saveToStorage({ language });
  },

  setActivePage: (page) => set({ activePage: page }),

  setFontSize: (fontSize) => {
    set({ fontSize });
    saveToStorage({ fontSize });
    document.documentElement.setAttribute("data-font-size", fontSize);
  },

  setChartTimeWindow: (chartTimeWindow) => {
    set({ chartTimeWindow });
    saveToStorage({ chartTimeWindow });
  },

  setBufferSize: (bufferSize) => {
    set({ bufferSize });
    saveToStorage({ bufferSize });
  },

  setAutoReconnect: (autoReconnect) => {
    set({ autoReconnect });
    saveToStorage({ autoReconnect });
  },
}));
