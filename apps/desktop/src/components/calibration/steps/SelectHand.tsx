import { useCalibrationStore } from "../calibrationStore";

export default function SelectHand() {
  const handedness = useCalibrationStore((s) => s.handedness);
  const setHandedness = useCalibrationStore((s) => s.setHandedness);

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">
        Select the hand you want to calibrate. This determines which sensor
        channels map to which fingers.
      </p>
      <div className="cal-hand-select">
        <label className={`cal-hand-option ${handedness === "right" ? "active" : ""}`}>
          <input
            type="radio"
            name="handedness"
            value="right"
            checked={handedness === "right"}
            onChange={() => setHandedness("right")}
          />
          <span className="cal-hand-icon">✋</span>
          <span>Right Hand</span>
        </label>
        <label className={`cal-hand-option ${handedness === "left" ? "active" : ""}`}>
          <input
            type="radio"
            name="handedness"
            value="left"
            checked={handedness === "left"}
            onChange={() => setHandedness("left")}
          />
          <span className="cal-hand-icon">🤚</span>
          <span>Left Hand</span>
        </label>
      </div>
    </div>
  );
}
