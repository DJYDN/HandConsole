import { useEffect } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import AppLayout from "./components/layout/AppLayout";
import Dashboard from "./pages/Dashboard";
import Connection from "./pages/Connection";
import LiveData from "./pages/LiveData";
import Calibration from "./pages/Calibration";
import Playback from "./pages/Playback";
import Logs from "./pages/Logs";
import Settings from "./pages/Settings";

export default function App() {
  const nav = useNavigate();

  useEffect(() => {
    // Restore window position/size from last session
    import("@tauri-apps/plugin-window-state").then((mod) => {
      mod.restoreState?.("main");
    }).catch(() => {});
  }, []);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      const map: Record<string, string> = {
        "1": "/dashboard", "2": "/connection", "3": "/livedata",
        "4": "/calibration", "5": "/playback", "6": "/logs",
        "7": "/settings",
      };
      const path = map[e.key];
      if (path) { e.preventDefault(); nav(path); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [nav]);

  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/connection" element={<Connection />} />
        <Route path="/livedata" element={<LiveData />} />
        <Route path="/calibration" element={<Calibration />} />
        <Route path="/playback" element={<Playback />} />
        <Route path="/logs" element={<Logs />} />
        <Route path="/settings" element={<Settings />} />
      </Route>
    </Routes>
  );
}
