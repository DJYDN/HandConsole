import { useCalibrationStore } from "../calibrationStore";

const FINGER_LABELS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

export default function PreviewResult() {
  const store = useCalibrationStore();

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">
        Review the calibration parameters before saving. You can go back to
        adjust any values.
      </p>

      <div className="cal-preview-summary">
        <div className="cal-preview-section">
          <h4>Hand</h4>
          <p>{store.handedness === "right" ? "Right" : "Left"} hand</p>
        </div>

        {store.capturedRest && (
          <div className="cal-preview-section">
            <h4>Rest pose sensor values</h4>
            <div className="cal-preview-channels">
              {store.capturedRest.channels.slice(0, 5).map((v, i) => (
                <span key={i}>CH{i + 1}: {v.toFixed(0)}</span>
              ))}
            </div>
          </div>
        )}

        {store.capturedOpen && (
          <div className="cal-preview-section">
            <h4>Open hand sensor values</h4>
            <div className="cal-preview-channels">
              {store.capturedOpen.channels.slice(0, 5).map((v, i) => (
                <span key={i}>CH{i + 1}: {v.toFixed(0)}</span>
              ))}
            </div>
          </div>
        )}

        {store.capturedFist && (
          <div className="cal-preview-section">
            <h4>Fist sensor values</h4>
            <div className="cal-preview-channels">
              {store.capturedFist.channels.slice(0, 5).map((v, i) => (
                <span key={i}>CH{i + 1}: {v.toFixed(0)}</span>
              ))}
            </div>
          </div>
        )}

        <div className="cal-preview-section">
          <h4>Mapping parameters</h4>
          <div className="cal-preview-table">
            <div className="cal-preview-tr cal-preview-tr-header">
              <span>Finger</span>
              <span>MCP max</span>
              <span>PIP ratio</span>
              <span>DIP ratio</span>
            </div>
            {FINGER_LABELS.map((name, i) => (
              <div key={name} className="cal-preview-tr">
                <span>{name}</span>
                <span>{store.mappingParams.mcpMaxDeg?.[i] ?? 75}°</span>
                <span>{(store.mappingParams.pipRatio?.[i] ?? 0.72).toFixed(2)}</span>
                <span>{(store.mappingParams.dipRatio?.[i] ?? 0.55).toFixed(2)}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="cal-preview-section">
          <h4>IMU zero offset</h4>
          <p>
            R: {store.imuZero.roll.toFixed(2)}° | P: {store.imuZero.pitch.toFixed(2)}° | Y: {store.imuZero.yaw.toFixed(2)}°
          </p>
        </div>
      </div>
    </div>
  );
}
