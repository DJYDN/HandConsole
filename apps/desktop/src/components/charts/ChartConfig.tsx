import type { ChartLayoutEntry } from "../../stores/layoutStore";
import "./ChartConfig.css";

const PRESET_COLORS = [
  "#3BA4FF", "#42C97A", "#FFB020", "#FF5C5C", "#C084FC",
  "#F97316", "#06B6D4", "#EC4899", "#84CC16", "#6366F1",
];

interface ChartConfigProps {
  chart: ChartLayoutEntry;
  onChange: (patch: Partial<ChartLayoutEntry>) => void;
  onResetView: () => void;
}

export default function ChartConfig({ chart, onChange, onResetView }: ChartConfigProps) {
  const toggleChannel = (key: string) => {
    onChange({
      channels: chart.channels.map((c) =>
        c.key === key ? { ...c, visible: !c.visible } : c
      ),
    });
  };

  const setColor = (key: string, color: string) => {
    onChange({
      channels: chart.channels.map((c) => (c.key === key ? { ...c, color } : c)),
    });
  };

  return (
    <div className="chart-config">
      <div className="chart-config-section">
        <h4>Channels</h4>
        {chart.channels.map((ch) => (
          <div key={ch.key} className="chart-config-row">
            <label className="config-check">
              <input
                type="checkbox"
                checked={ch.visible}
                onChange={() => toggleChannel(ch.key)}
              />
              <span>{ch.label}</span>
            </label>
            <div className="color-picker">
              {PRESET_COLORS.map((color) => (
                <button
                  key={color}
                  className={`color-swatch ${ch.color === color ? "active" : ""}`}
                  style={{ background: color }}
                  onClick={() => setColor(ch.key, color)}
                  title={color}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <div className="chart-config-section">
        <h4>View</h4>
        <div className="chart-config-grid">
          <label>
            Mode
            <select
              value={chart.timeViewMode}
              onChange={(e) =>
                onChange({
                  timeViewMode: e.target.value as ChartLayoutEntry["timeViewMode"],
                  followLatest: e.target.value === "live",
                  timeRangeStartMs: null,
                  timeRangeEndMs: null,
                })
              }
            >
              <option value="full">Full Session</option>
              <option value="live">Live Follow</option>
            </select>
          </label>
          <label>
            Live Window (s)
            <input
              type="number"
              min={1}
              max={120}
              value={chart.timeWindow}
              onChange={(e) => onChange({ timeWindow: Number(e.target.value) || 10 })}
            />
          </label>
          <label>
            Y Min
            <input
              type="number"
              value={chart.yMin ?? ""}
              placeholder="auto"
              onChange={(e) => onChange({ yMin: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
          <label>
            Y Max
            <input
              type="number"
              value={chart.yMax ?? ""}
              placeholder="auto"
              onChange={(e) => onChange({ yMax: e.target.value ? Number(e.target.value) : null })}
            />
          </label>
        </div>
        <button className="btn btn-sm chart-reset-btn" onClick={onResetView}>
          Reset View
        </button>
      </div>
    </div>
  );
}
