import { useCalibrationStore } from "../calibrationStore";

const FINGER_LABELS = ["Thumb", "Index", "Middle", "Ring", "Pinky"];

export default function AdjustRatios() {
  const mappingParams = useCalibrationStore((s) => s.mappingParams);
  const setMappingParams = useCalibrationStore((s) => s.setMappingParams);

  const updateFinger = (i: number, field: "mcpMaxDeg" | "pipRatio" | "dipRatio", value: number) => {
    const updated = {
      ...mappingParams,
      [field]: [...(mappingParams[field] ?? [])],
    };
    if (updated[field]) {
      (updated[field] as number[])[i] = value;
    }
    setMappingParams(updated);
  };

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">
        Adjust the mapping parameters per finger. Changes apply in real time to
        the 3D hand preview below.
      </p>
      <div className="cal-ratio-grid">
        <div className="cal-ratio-header">
          <span className="cal-ratio-col-finger">Finger</span>
          <span className="cal-ratio-col">MCP max (°)</span>
          <span className="cal-ratio-col">PIP ratio</span>
          <span className="cal-ratio-col">DIP ratio</span>
        </div>
        {FINGER_LABELS.map((name, i) => (
          <div key={name} className="cal-ratio-row">
            <span className="cal-ratio-col-finger">{name}</span>
            <div className="cal-ratio-col">
              <input
                type="range"
                min={10}
                max={120}
                value={mappingParams.mcpMaxDeg?.[i] ?? 75}
                onChange={(e) => updateFinger(i, "mcpMaxDeg", Number(e.target.value))}
              />
              <span className="cal-ratio-val">{mappingParams.mcpMaxDeg?.[i] ?? 75}°</span>
            </div>
            <div className="cal-ratio-col">
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.01}
                value={mappingParams.pipRatio?.[i] ?? 0.72}
                onChange={(e) => updateFinger(i, "pipRatio", Number(e.target.value))}
              />
              <span className="cal-ratio-val">{(mappingParams.pipRatio?.[i] ?? 0.72).toFixed(2)}</span>
            </div>
            <div className="cal-ratio-col">
              <input
                type="range"
                min={0.1}
                max={1.0}
                step={0.01}
                value={mappingParams.dipRatio?.[i] ?? 0.55}
                onChange={(e) => updateFinger(i, "dipRatio", Number(e.target.value))}
              />
              <span className="cal-ratio-val">{(mappingParams.dipRatio?.[i] ?? 0.55).toFixed(2)}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
