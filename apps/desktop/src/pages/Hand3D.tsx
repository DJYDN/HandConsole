import { useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import HandView, { type HandViewHandle } from "../components/hand3d/HandView";
import { frameToHandPose } from "../components/hand3d/JointMapper";
import type { SensorFrame } from "../types/frame";
import "./Hand3D.css";

export default function Hand3D() {
  const handRef = useRef<HandViewHandle>(null);
  const [fps, setFps] = useState(0);
  const [angles, setAngles] = useState<number[]>([]);
  const frameCountRef = useRef(0);
  const fpsTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const latestFrameRef = useRef<SensorFrame | null>(null);
  const [connected, setConnected] = useState(false);

  // Handle incoming frames
  useEffect(() => {
    const unlisten = listen<SensorFrame>("stream/frame", (event) => {
      const frame = event.payload;
      latestFrameRef.current = frame;

      // Update hand pose
      handRef.current?.updateFromFrame(frame);

      // Track FPS
      frameCountRef.current++;

      // Show finger angles
      let displayAngles: number[];
      if (frame.derived?.finger_angles?.length >= 5) {
        displayAngles = frame.derived.finger_angles;
      } else {
        const pose = frameToHandPose(frame);
        displayAngles = pose.finger.map((f) => +(f.mcp * (180 / Math.PI)).toFixed(1));
      }
      setAngles(displayAngles);
      handRef.current?.updateAngles(displayAngles);
    });

    // FPS counter
    fpsTimerRef.current = setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    // Connection status
    const unlistenStatus = listen<{ status: string }>("connection/status_changed", (event) => {
      setConnected(event.payload.status === "connected");
    });

    return () => {
      unlisten.then((f) => f());
      unlistenStatus.then((f) => f());
      if (fpsTimerRef.current) clearInterval(fpsTimerRef.current);
    };
  }, []);

  const resetCamera = () => handRef.current?.resetCamera();

  const FINGER_LABELS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

  return (
    <div className="page hand3d-page">
      <div className="hand3d-main">
        <HandView ref={handRef} />
      </div>

      <div className="hand3d-sidebar">
        <div className="hand3d-info">
          <div className="hand3d-info-row">
            <span className="hand3d-label">Status</span>
            <span className={`hand3d-value ${connected ? "connected" : "idle"}`}>
              {connected ? "● Connected" : "○ Idle"}
            </span>
          </div>
          <div className="hand3d-info-row">
            <span className="hand3d-label">FPS</span>
            <span className="hand3d-value">{fps}</span>
          </div>
        </div>

        <div className="hand3d-angles">
          <h4>Finger Angles (°)</h4>
          {angles.length === 5 ? (
            <table className="angle-table">
              <tbody>
                {FINGER_LABELS.map((label, i) => (
                  <tr key={label}>
                    <td>
                      <span
                        className="color-dot"
                        style={{
                          background: [
                            "#ff6b35", "#3ba4ff", "#42c97a",
                            "#ffb020", "#c084fc",
                          ][i],
                        }}
                      />
                      {label}
                    </td>
                    <td className="angle-value">{angles[i]?.toFixed(1) ?? "0.0"}°</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hand3d-empty">Waiting for data...</p>
          )}
        </div>

        <button className="btn btn-sm" onClick={resetCamera} title="Reset camera view">
          Reset View
        </button>
      </div>
    </div>
  );
}
