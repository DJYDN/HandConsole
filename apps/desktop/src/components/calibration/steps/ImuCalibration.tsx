import { useCallback, useEffect, useRef, useState } from "react";
import { useStreamStore } from "../../../stores/streamStore";
import { useCalibrationStore } from "../calibrationStore";

const CAPTURE_FRAMES = 30;

export default function ImuCalibration() {
  const imuZero = useCalibrationStore((s) => s.imuZero);
  const setImuZero = useCalibrationStore((s) => s.setImuZero);
  const frames = useStreamStore((s) => s.frames);
  const [capturing, setCapturing] = useState(false);
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState(false);
  const accRef = useRef<{ roll: number; pitch: number; yaw: number }[]>([]);
  const latestFrame = frames[frames.length - 1];

  const startCapture = useCallback(() => {
    accRef.current = [];
    setCapturing(true);
    setProgress(0);
    setDone(false);
  }, []);

  useEffect(() => {
    if (!capturing || !latestFrame) return;
    accRef.current.push({
      roll: latestFrame.imu.roll,
      pitch: latestFrame.imu.pitch,
      yaw: latestFrame.imu.yaw,
    });
    setProgress(accRef.current.length);
    if (accRef.current.length >= CAPTURE_FRAMES) {
      const sum = { roll: 0, pitch: 0, yaw: 0 };
      for (const v of accRef.current) {
        sum.roll += v.roll;
        sum.pitch += v.pitch;
        sum.yaw += v.yaw;
      }
      const avg = {
        roll: sum.roll / CAPTURE_FRAMES,
        pitch: sum.pitch / CAPTURE_FRAMES,
        yaw: sum.yaw / CAPTURE_FRAMES,
      };
      setImuZero(avg);
      setCapturing(false);
      setDone(true);
    }
  }, [capturing, latestFrame, setImuZero]);

  const currentMinusZero = latestFrame
    ? {
        roll: latestFrame.imu.roll - imuZero.roll,
        pitch: latestFrame.imu.pitch - imuZero.pitch,
        yaw: latestFrame.imu.yaw - imuZero.yaw,
      }
    : null;

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">
        Place the hand sensor on a level surface and capture the IMU zero offset.
      </p>

      {/* Live IMU display */}
      {latestFrame && (
        <div className="cal-imu-display">
          <div className="cal-imu-row">
            <span>Roll</span>
            <span className="cal-imu-val">{latestFrame.imu.roll.toFixed(2)}°</span>
            {done && (
              <span className="cal-imu-corrected">
                → {(currentMinusZero?.roll ?? 0).toFixed(2)}°
              </span>
            )}
          </div>
          <div className="cal-imu-row">
            <span>Pitch</span>
            <span className="cal-imu-val">{latestFrame.imu.pitch.toFixed(2)}°</span>
            {done && (
              <span className="cal-imu-corrected">
                → {(currentMinusZero?.pitch ?? 0).toFixed(2)}°
              </span>
            )}
          </div>
          <div className="cal-imu-row">
            <span>Yaw</span>
            <span className="cal-imu-val">{latestFrame.imu.yaw.toFixed(2)}°</span>
            {done && (
              <span className="cal-imu-corrected">
                → {(currentMinusZero?.yaw ?? 0).toFixed(2)}°
              </span>
            )}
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
            <span>
              Zero offset: R={imuZero.roll.toFixed(2)}° P={imuZero.pitch.toFixed(2)}° Y={imuZero.yaw.toFixed(2)}°
            </span>
            <button className="btn btn-sm" onClick={startCapture}>
              Recapture
            </button>
          </div>
        ) : (
          <button className="btn btn-primary" onClick={startCapture}>
            Capture IMU Zero
          </button>
        )}
      </div>
    </div>
  );
}
