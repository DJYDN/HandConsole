import { useEffect, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { useConnectionStore } from "../stores/connectionStore";
import { useStreamStore } from "../stores/streamStore";
import { useLayoutStore } from "../stores/layoutStore";
import type { ChartChannel } from "../components/charts/LiveChart";
import { useT } from "../i18n/useT";
import Charts from "./Charts";
import Hand3D from "./Hand3D";
import "./Dashboard.css";

interface StatsEvent {
  sample_rate: number;
  frame_count: number;
  dropped: number;
}

type TabId = "charts" | "hand3d";

// ── Chart template helpers (module-level, shared by toolbar) ──

const PRESET_COLORS = [
  "#3BA4FF", "#42C97A", "#FFB020", "#FF5C5C", "#C084FC",
  "#F97316", "#06B6D4", "#EC4899", "#84CC16", "#6366F1",
];

function makeChannels(
  keys: string[],
  labels: string[],
  visibleKeys?: string[]
): ChartChannel[] {
  return keys.map((key, i) => ({
    key,
    label: labels[i] ?? key,
    color: PRESET_COLORS[i % PRESET_COLORS.length],
    visible: visibleKeys ? visibleKeys.includes(key) : true,
  }));
}

const ALL_CHANNEL_KEYS = [
  "raw_ch1", "raw_ch2", "raw_ch3", "raw_ch4", "raw_ch5",
  "imu_roll", "imu_pitch", "imu_yaw",
  "finger_1", "finger_2", "finger_3", "finger_4", "finger_5",
];

const ALL_CHANNEL_LABELS = [
  "Raw CH1", "Raw CH2", "Raw CH3", "Raw CH4", "Raw CH5",
  "IMU Roll", "IMU Pitch", "IMU Yaw",
  "Finger 1", "Finger 2", "Finger 3", "Finger 4", "Finger 5",
];

const DEFAULT_H = 15;
const MIN_W = 3;
const MIN_H = 10;

let nextId = 1;

function addChart(
  title: string,
  channels: ChartChannel[],
  gridX: number,
  gridY: number,
  gridW: number,
  gridH: number
) {
  const id = `chart_${nextId++}`;
  useLayoutStore.setState((s) => ({
    chartLayouts: [
      ...s.chartLayouts,
      {
        id, title, channels, timeWindow: 10,
        timeViewMode: "full", followLatest: false,
        timeRangeStartMs: null, timeRangeEndMs: null,
        yMin: null, yMax: null,
        x: gridX, y: gridY, w: gridW, h: gridH,
        minW: MIN_W, minH: MIN_H,
      },
    ],
  }));
}

function findMaxY() {
  const layouts = useLayoutStore.getState().chartLayouts;
  return layouts.reduce(
    (max, c) => Math.max(max, (c.y ?? 0) + (c.h ?? DEFAULT_H)),
    0
  );
}

function addBlank() {
  const baseY = findMaxY();
  addChart("New Chart", makeChannels(["raw_ch1"], ["Raw CH1"]), 0, baseY, 12, DEFAULT_H);
}

function addOverview() {
  const visibleKeys = ["raw_ch1", "raw_ch2", "raw_ch3", "raw_ch4", "raw_ch5"];
  const baseY = findMaxY();
  addChart("Overview", makeChannels(ALL_CHANNEL_KEYS, ALL_CHANNEL_LABELS, visibleKeys), 0, baseY, 12, DEFAULT_H);
}

function addPerFinger() {
  const baseY = findMaxY();
  const COL = 4;
  const ROW_H = DEFAULT_H;

  for (let i = 0; i < 3; i++) {
    addChart(
      `Finger ${i + 1}`,
      [{ key: `finger_${i + 1}`, label: `Finger ${i + 1}`, color: PRESET_COLORS[i], visible: true }],
      i * COL, baseY, COL, ROW_H
    );
  }

  for (let i = 0; i < 2; i++) {
    addChart(
      `Finger ${i + 4}`,
      [{ key: `finger_${i + 4}`, label: `Finger ${i + 4}`, color: PRESET_COLORS[i + 3], visible: true }],
      i * COL, baseY + ROW_H, COL, ROW_H
    );
  }

  addChart(
    "IMU Orientation",
    makeChannels(["imu_roll", "imu_pitch", "imu_yaw"], ["Roll", "Pitch", "Yaw"]),
    2 * COL, baseY + ROW_H, COL, ROW_H
  );
}

function addIMU() {
  const baseY = findMaxY();
  addChart(
    "IMU Orientation",
    makeChannels(["imu_roll", "imu_pitch", "imu_yaw"], ["Roll", "Pitch", "Yaw"]),
    0, baseY, 12, DEFAULT_H
  );
}

function addRawVsFiltered() {
  const baseY = findMaxY();
  addChart(
    "Raw vs Filtered",
    makeChannels(["raw_ch1", "filtered_ch1"], ["Raw CH1", "Filtered CH1"]),
    0, baseY, 12, DEFAULT_H
  );
}

function clearAll() {
  useLayoutStore.setState({ chartLayouts: [] });
}

export default function Dashboard() {
  const t = useT();
  const { status, connectionType, portName } = useConnectionStore();
  const { sampleRate, frameCount, droppedFrames, setStats, isRecording, recordingName } = useStreamStore();
  const chartCount = useLayoutStore((s) => s.chartLayouts.length);
  const [latestFrame, setLatestFrame] = useState<string>("--");
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const saved = localStorage.getItem("dashboard_active_tab");
    return saved === "charts" || saved === "hand3d" ? saved : "charts";
  });

  function switchTab(tab: TabId) {
    setActiveTab(tab);
    localStorage.setItem("dashboard_active_tab", tab);
  }

  useEffect(() => {
    const unlistenStats = listen<StatsEvent>("stream/stats", (event) => {
      setStats(event.payload.sample_rate, event.payload.frame_count, event.payload.dropped);
    });

    const unlistenFrame = listen("stream/frame", () => {
      setLatestFrame(new Date().toLocaleTimeString());
    });

    return () => {
      unlistenStats.then((f) => f());
      unlistenFrame.then((f) => f());
    };
  }, [setStats]);

  const statusColor =
    status === "connected"
      ? "var(--success)"
      : status === "error"
        ? "var(--danger)"
        : status === "connecting" || status === "reconnecting"
          ? "var(--warning)"
          : "var(--text-secondary)";

  const statusLabels: Record<string, string> = {
    idle: t("status.idle"),
    connected: t("status.connected"),
    connecting: t("status.connecting"),
    reconnecting: t("status.reconnecting"),
    error: t("status.error"),
  };

  return (
    <div className="page dashboard">
      <div className="status-cards">
        <div className="card">
          <div className="card-label">{t("dashboard.connection")}</div>
          <div className="card-value" style={{ color: statusColor }}>
            ◉ {statusLabels[status] || status}
          </div>
          {portName && (
            <div className="card-sub">
              {connectionType === "simulator" ? "Virtual Sensor" : portName}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-label">{t("dashboard.sample_rate")}</div>
          <div className="card-value">{sampleRate > 0 ? `${sampleRate} Hz` : "--"}</div>
        </div>

        <div className="card">
          <div className="card-label">{t("dashboard.frames_received")}</div>
          <div className="card-value">{frameCount.toLocaleString()}</div>
          <div className="card-sub">
            {latestFrame}
            {droppedFrames > 0 && (
              <span style={{ color: "var(--danger)", marginLeft: 8 }}>
                {droppedFrames} {t("dashboard.dropped")}
              </span>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-label">Recording</div>
          <div className="card-value">
            <button
              className={`btn btn-sm ${isRecording ? "btn-danger" : "btn-primary"}`}
              onClick={async () => {
                if (isRecording) {
                  try {
                    await invoke("stop_recording");
                    useStreamStore.getState().setRecording(false);
                  } catch (e) {
                    console.error("Failed to stop recording:", e);
                  }
                } else {
                  try {
                    const id: string = await invoke("start_recording", {
                      name: `session_${Date.now()}`,
                    });
                    useStreamStore.getState().setRecording(true, id);
                  } catch (e) {
                    console.error("Failed to start recording:", e);
                  }
                }
              }}
            >
              {isRecording ? "⏹ Stop" : "⏺ Record"}
            </button>
          </div>
          {isRecording && recordingName && (
            <div className="card-sub" style={{ color: "var(--danger)" }}>
              {recordingName}
            </div>
          )}
        </div>
      </div>

      <div className="dashboard-tabs">
        <button
          className={`dashboard-tab ${activeTab === "charts" ? "active" : ""}`}
          onClick={() => switchTab("charts")}
          title={t("dashboard.charts_tab")}
        >
          {t("dashboard.charts_tab")}
        </button>
        <button
          className={`dashboard-tab ${activeTab === "hand3d" ? "active" : ""}`}
          onClick={() => switchTab("hand3d")}
          title={t("dashboard.hand3d_tab")}
        >
          {t("dashboard.hand3d_tab")}
        </button>

        <div className="dashboard-tabs-spacer" />

        {activeTab === "charts" && (
          <div className="dashboard-tabs-actions">
            <button className="btn btn-sm" onClick={addBlank} title={t("charts.add_chart")}>
              + Chart
            </button>
            <button className="btn btn-sm" onClick={addOverview} title={t("charts.overview")}>
              Overview
            </button>
            <button className="btn btn-sm" onClick={addPerFinger} title={t("charts.per_finger")}>
              Per Finger
            </button>
            <button className="btn btn-sm" onClick={addIMU} title={t("charts.imu")}>
              IMU
            </button>
            <button className="btn btn-sm" onClick={addRawVsFiltered} title={t("charts.raw_vs_filt")}>
              Raw vs Filt
            </button>
            {chartCount > 0 && (
              <button className="btn btn-sm btn-danger" onClick={clearAll} title={t("charts.clear_all")}>
                Clear All
              </button>
            )}
          </div>
        )}
      </div>

      <div className="dashboard-tab-content">
        <div style={{ display: activeTab === "charts" ? "block" : "none", height: "100%" }}>
          <Charts />
        </div>
        <div style={{ display: activeTab !== "charts" ? "block" : "none", height: "100%" }}>
          <Hand3D />
        </div>
      </div>
    </div>
  );
}
