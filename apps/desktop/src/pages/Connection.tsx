import { useEffect } from "react";
import SerialTab from "../components/connection/SerialTab";
import BleTab from "../components/connection/BleTab";
import SerialMonitor from "../components/connection/SerialMonitor";
import { invoke } from "@tauri-apps/api/core";
import { useT } from "../i18n/useT";
import { useConnectionStore } from "../stores/connectionStore";
import "./Connection.css";

interface SimulatorStatePayload {
  running: boolean;
  config: {
    channel_count: number;
    sample_rate_hz: number;
    mode: "Sine" | "Triangle" | "Sawtooth" | "Step" | "Noise";
    noise_level: number;
    imu_enabled: boolean;
  };
}

export default function Connection() {
  const t = useT();
  const activeTab = useConnectionStore((s) => s.activeConnectionTab);
  const simulator = useConnectionStore((s) => s.simulator);
  const setActiveConnectionTab = useConnectionStore((s) => s.setActiveConnectionTab);
  const setSimulatorState = useConnectionStore((s) => s.setSimulatorState);

  useEffect(() => {
    if (simulator.loaded) return;
    let active = true;

    void invoke<SimulatorStatePayload>("simulator_get_state")
      .then((state) => {
        if (!active) return;
        setSimulatorState({
          running: state.running,
          mode: state.config.mode,
          channelCount: state.config.channel_count,
          sampleRate: state.config.sample_rate_hz,
          noiseLevel: state.config.noise_level,
          imuEnabled: state.config.imu_enabled,
          loaded: true,
        });
      })
      .catch(() => {
        if (!active) return;
        setSimulatorState({ loaded: true });
      });

    return () => {
      active = false;
    };
  }, [setSimulatorState, simulator.loaded]);

  const startSimulator = async () => {
    try {
      await invoke("simulator_start", {
        configJson: JSON.stringify({
          channel_count: simulator.channelCount,
          sample_rate_hz: simulator.sampleRate,
          mode: simulator.mode,
          noise_level: simulator.noiseLevel,
          inject_faults: false,
          imu_enabled: simulator.imuEnabled,
        }),
      });
      setSimulatorState({ running: true, loaded: true });
    } catch (e) {
      console.error("Simulator start error:", e);
    }
  };

  const stopSimulator = async () => {
    try {
      await invoke("simulator_stop");
      setSimulatorState({ running: false, loaded: true });
    } catch (e) {
      console.error("Simulator stop error:", e);
    }
  };

  const tabs = [
    { id: "serial", key: "connection.serial_tab" },
    { id: "ble", key: "connection.ble_tab" },
    { id: "simulator", key: "connection.simulator_tab" },
    { id: "monitor", key: "connection.serial_monitor_tab" },
  ] as const;

  const simModes: Record<string, string> = {
    Sine: t("sim.mode_sine"),
    Triangle: t("sim.mode_triangle"),
    Sawtooth: t("sim.mode_sawtooth"),
    Step: t("sim.mode_step"),
    Noise: t("sim.mode_noise"),
  };

  return (
    <div className="page connection-page">
      <h2>{t("nav.connection")}</h2>
      <div className="tab-bar">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            className={`tab ${activeTab === tab.id ? "active" : ""}`}
            onClick={() => setActiveConnectionTab(tab.id)}
          >
            {t(tab.key)}
          </button>
        ))}
      </div>
      <div className="tab-content">
        <div style={{ display: activeTab === "serial" ? "block" : "none", height: activeTab === "serial" ? "100%" : undefined }}>
          <SerialTab />
        </div>
        <div style={{ display: activeTab === "ble" ? "block" : "none", height: activeTab === "ble" ? "100%" : undefined }}>
          <BleTab />
        </div>
        <div style={{ display: activeTab === "monitor" ? "block" : "none", height: activeTab === "monitor" ? "100%" : undefined }}>
          <SerialMonitor />
        </div>
        <div style={{ display: activeTab === "simulator" ? "block" : "none", height: activeTab === "simulator" ? "100%" : undefined }}>
          <div className="simulator-tab">
            <div className="config-grid">
              <label>
                {t("connection.waveform")}
                <select
                  value={simulator.mode}
                  onChange={(e) => setSimulatorState({ mode: e.target.value as typeof simulator.mode })}
                >
                  {Object.entries(simModes).map(([val, label]) => (
                    <option key={val} value={val}>{label}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("connection.channels")}
                <input
                  type="number"
                  value={simulator.channelCount}
                  min={1}
                  max={16}
                  onChange={(e) => setSimulatorState({ channelCount: Number(e.target.value) })}
                />
              </label>
              <label>
                {t("connection.sample_rate")}
                <input
                  type="number"
                  value={simulator.sampleRate}
                  min={1}
                  max={200}
                  onChange={(e) => setSimulatorState({ sampleRate: Number(e.target.value) })}
                />
              </label>
              <label>
                {t("connection.noise_level")}
                <input
                  type="number"
                  value={simulator.noiseLevel}
                  min={0}
                  max={1}
                  step={0.01}
                  onChange={(e) => setSimulatorState({ noiseLevel: Number(e.target.value) })}
                />
              </label>
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={simulator.imuEnabled}
                  onChange={(e) => setSimulatorState({ imuEnabled: e.target.checked })}
                />
                {t("connection.imu_enabled")}
              </label>
            </div>
            <div className="connection-actions">
              {!simulator.running ? (
                <button className="btn btn-primary" onClick={startSimulator}>
                  {t("connection.start_sim")}
                </button>
              ) : (
                <button className="btn btn-danger" onClick={stopSimulator}>
                  {t("connection.stop_sim")}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
