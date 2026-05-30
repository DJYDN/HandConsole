import type { HandViewHandle } from "../hand3d/HandView";
import { useCalibrationStore } from "./calibrationStore";
import SelectHand from "./steps/SelectHand";
import CapturePose from "./steps/CapturePose";
import AdjustRatios from "./steps/AdjustRatios";
import ImuCalibration from "./steps/ImuCalibration";
import PreviewResult from "./steps/PreviewResult";
import SaveProfile from "./steps/SaveProfile";

interface Props {
  handRef: React.RefObject<HandViewHandle | null>;
  onClose: () => void;
  onSaved: () => void;
}

export default function CalibrationWizard({ onClose, onSaved }: Props) {
  // Steps defined INSIDE the component so closures capture onSaved correctly
  const STEPS = [
    { label: "Hand", title: "Select Hand", comp: SelectHand },
    { label: "Rest", title: "Rest Pose", comp: () => (
      <CapturePose
        label="Rest pose"
        description="Hold your hand in a natural relaxed position and capture the sensor baseline."
        onCapture={(p) => useCalibrationStore.getState().setCapturedRest(p)}
        alreadyCaptured={!!useCalibrationStore.getState().capturedRest}
      />
    )},
    { label: "Open", title: "Open Hand", comp: () => (
      <CapturePose
        label="Open hand"
        description="Open your hand fully (fingers extended) and capture."
        onCapture={(p) => useCalibrationStore.getState().setCapturedOpen(p)}
        alreadyCaptured={!!useCalibrationStore.getState().capturedOpen}
      />
    )},
    { label: "Fist", title: "Fist", comp: () => (
      <CapturePose
        label="Fist"
        description="Make a fist (fingers fully curled) and capture."
        onCapture={(p) => useCalibrationStore.getState().setCapturedFist(p)}
        alreadyCaptured={!!useCalibrationStore.getState().capturedFist}
      />
    )},
    { label: "Ratios", title: "Joint Ratios", comp: AdjustRatios },
    { label: "IMU", title: "IMU Zero", comp: ImuCalibration },
    { label: "Preview", title: "Preview", comp: PreviewResult },
    { label: "Save", title: "Save", comp: () => <SaveProfile onSaved={onSaved} /> },
  ];

  const currentStep = useCalibrationStore((s) => s.currentStep);
  const nextStep = useCalibrationStore((s) => s.nextStep);
  const prevStep = useCalibrationStore((s) => s.prevStep);

  const StepComp = STEPS[currentStep].comp;
  const isFirst = currentStep === 0;
  const isLast = currentStep === STEPS.length - 1;

  return (
    <div className="cal-wizard">
      {/* Step indicator */}
      <div className="cal-steps">
        {STEPS.map((s, i) => (
          <div
            key={s.label}
            className={`cal-step-indicator ${i === currentStep ? "active" : ""} ${i < currentStep ? "done" : ""}`}
          >
            <div className="cal-step-badge">{i < currentStep ? "✓" : i + 1}</div>
            <span className="cal-step-label">{s.label}</span>
          </div>
        ))}
      </div>

      {/* Step content */}
      <div className="cal-step-body">
        <h3>{STEPS[currentStep].title}</h3>
        <StepComp />
      </div>

      {/* Navigation */}
      <div className="cal-step-nav">
        <div>
          {!isFirst && (
            <button className="btn" onClick={prevStep}>
              ← Back
            </button>
          )}
        </div>
        <div className="cal-step-nav-right">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          {!isLast && (
            <button className="btn btn-primary" onClick={nextStep}>
              Next →
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
