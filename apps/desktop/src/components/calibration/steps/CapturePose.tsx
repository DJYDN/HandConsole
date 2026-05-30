import { useCallback, useEffect, useRef, useState } from "react";
import { useStreamStore } from "../../../stores/streamStore";
import type { CapturedPose } from "../calibrationStore";

interface Props {
  label: string;
  description: string;
  /** Called with averaged channel values when capture completes */
  onCapture: (pose: CapturedPose) => void;
  alreadyCaptured: boolean;
}

/** Number of frames to average for a stable reading */
const CAPTURE_FRAMES = 30;

export default function CapturePose({ label, description, onCapture, alreadyCaptured }: Props) {
  const frames = useStreamStore((s) => s.frames);
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(alreadyCaptured);
  const accRef = useRef<number[][]>([]);

  const latestFrame = frames[frames.length - 1];

  const startCapture = useCallback(() => {
    accRef.current = [];
    setCapturing(true);
    setProgress(0);
    setDone(false);
  }, []);

  // Accumulate frames during capture
  useEffect(() => {
    if (!capturing || !latestFrame || latestFrame.raw_channels.length === 0) return;
    accRef.current.push([...latestFrame.raw_channels]);
    const count = accRef.current.length;
    setProgress(count);

    if (count >= CAPTURE_FRAMES) {
      // Average all captured frames
      const chCount = accRef.current[0].length;
      const avg = new Array(chCount).fill(0);
      for (const frame of accRef.current) {
        for (let i = 0; i < chCount; i++) {
          avg[i] += frame[i];
        }
      }
      for (let i = 0; i < chCount; i++) {
        avg[i] /= count;
      }
      setCapturing(false);
      setDone(true);
      onCapture({ channels: avg });
    }
  }, [capturing, latestFrame, onCapture]);

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">{description}</p>

      {/* Live sensor preview */}
      {latestFrame && (
        <div className="cal-sensor-preview">
          <div className="cal-sensor-label">Live sensor values:</div>
          <div className="cal-sensor-bars">
            {latestFrame.raw_channels.slice(0, 5).map((v, i) => {
              const pct = Math.min(100, (v / 1023) * 100);
              return (
                <div key={i} className="cal-sensor-bar-wrap">
                  <div className="cal-sensor-bar-label">CH{i + 1}</div>
                  <div className="cal-sensor-bar-track">
                    <div
                      className="cal-sensor-bar-fill"
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <div className="cal-sensor-bar-val">{v.toFixed(0)}</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="cal-capture-actions">
        {capturing ? (
          <div className="cal-capture-progress">
            <div className="cal-progress-bar">
              <div
                className="cal-progress-fill"
                style={{ width: `${(progress / CAPTURE_FRAMES) * 100}%` }}
              />
            </div>
            <span>Capturing… {progress}/{CAPTURE_FRAMES}</span>
          </div>
        ) : done ? (
          <div className="cal-capture-done">
            <span className="cal-checkmark">✓</span>
            <span>{label} captured</span>
            <button className="btn btn-sm" onClick={startCapture}>
              Recapture
            </button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={startCapture}>
            Start Capture
          </button>
        )}
      </div>
    </div>
  );
}
