import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { listen } from "@tauri-apps/api/event";
import NavRail from "./NavRail";
import StatusBar from "./StatusBar";
import ToastContainer from "./ToastContainer";
import { useConnectionStore } from "../../stores/connectionStore";
import { useStreamStore } from "../../stores/streamStore";
import { useLiveDataViewStore } from "../../stores/liveDataViewStore";
import type { SensorFrame } from "../../types/frame";
import "./AppLayout.css";

interface StatusEvent {
  status: string;
  connection_type: string;
  id: string;
  port_name: string;
  error_message?: string;
  reconnect_attempts?: number;
  max_reconnect_attempts?: number;
}

export default function AppLayout() {
  const { setConnected, setDisconnected, setReconnecting, setError, setSimulatorState } = useConnectionStore();

  useEffect(() => {
    const unlistenStatus = listen<StatusEvent>("connection/status_changed", (event) => {
      const { status, connection_type, id, port_name } = event.payload;
      if (status === "connected") {
        setConnected(
          connection_type as "serial" | "ble" | "simulator",
          id,
          port_name || ""
        );
        useStreamStore.getState().resetChartSession(`${connection_type}:${id}`);
        useLiveDataViewStore.getState().resetScrollState();
        if (connection_type === "simulator") {
          setSimulatorState({ running: true, loaded: true });
        }
      } else if (status === "idle") {
        if (connection_type === "simulator") {
          setSimulatorState({ running: false, loaded: true });
        }
        setDisconnected();
      } else if (status === "reconnecting") {
        setReconnecting(
          event.payload.reconnect_attempts ?? 1,
          event.payload.max_reconnect_attempts ?? 5
        );
      } else if (status === "error") {
        setError(event.payload.error_message || "Connection error");
      }
    });

    const unlistenStream = listen<SensorFrame>("stream/frame", (event) => {
      useStreamStore.getState().addFrame(event.payload);
    });

    const unlistenPlayback = listen<SensorFrame>("playback/frame", (event) => {
      useStreamStore.getState().addFrame(event.payload);
    });

    return () => {
      unlistenStatus.then((f) => f());
      unlistenStream.then((f) => f());
      unlistenPlayback.then((f) => f());
    };
  }, [setConnected, setDisconnected, setError, setReconnecting, setSimulatorState]);

  return (
    <div className="app-layout">
      <NavRail />
      <div className="main-area">
        <div className="content-area">
          <Outlet />
        </div>
        <StatusBar />
      </div>
      <ToastContainer />
    </div>
  );
}
