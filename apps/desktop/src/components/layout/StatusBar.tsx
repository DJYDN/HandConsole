import { useConnectionStore } from "../../stores/connectionStore";
import { useSerialMonitorStore } from "../../stores/serialMonitorStore";
import { useStreamStore } from "../../stores/streamStore";
import { useT } from "../../i18n/useT";
import "./StatusBar.css";

export default function StatusBar() {
  const t = useT();
  const { status, portName, reconnectAttempts, maxReconnectAttempts } = useConnectionStore();
  const { rxBytes, txBytes } = useSerialMonitorStore();
  const isRecording = useStreamStore((s) => s.isRecording);

  const isConnected = status === "connected";
  const statusClass = isConnected ? "status-connected" : "status-disconnected";
  const statusText = isConnected
    ? `${t("status.connected")}${portName ? ` — ${portName}` : ""}`
    : status === "reconnecting"
      ? `Reconnecting (${reconnectAttempts}/${maxReconnectAttempts})...`
      : t("status.disconnected");

  return (
    <div className="status-bar">
      <span className={`status-item ${statusClass}`}>
        <span className="status-dot" />
        {statusText}
      </span>
      {isRecording && (
        <span className="status-item status-recording">
          <span className="recording-dot" />
          REC
        </span>
      )}
      <span className="status-item">{t("status.rx")}: {rxBytes.toLocaleString()}</span>
      <span className="status-item">{t("status.tx")}: {txBytes.toLocaleString()}</span>
    </div>
  );
}
