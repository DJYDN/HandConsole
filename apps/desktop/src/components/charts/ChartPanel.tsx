import { useState, useRef } from "react";
import LiveChart, { type LiveChartHandle } from "./LiveChart";
import ChartConfig from "./ChartConfig";
import { useT } from "../../i18n/useT";
import type { ChartLayoutEntry } from "../../stores/layoutStore";
import "./ChartPanel.css";

interface ChartPanelProps {
  chart: ChartLayoutEntry;
  onClose: (id: string) => void;
  onChange: (id: string, patch: Partial<ChartLayoutEntry>) => void;
}

export default function ChartPanel({ chart, onClose, onChange }: ChartPanelProps) {
  const t = useT();
  const [showConfig, setShowConfig] = useState(false);
  const chartRef = useRef<LiveChartHandle>(null);

  const handleScreenshot = () => {
    const url = chartRef.current?.getScreenshot();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${chart.title.replace(/\s+/g, "_")}_${Date.now()}.png`;
    a.click();
  };

  return (
    <div className="chart-panel">
      <div className="chart-panel-header">
        <span className="chart-title">{chart.title}</span>
        <div className="chart-controls">
          <button
            className="btn btn-sm"
            onClick={handleScreenshot}
            title={t("chart.screenshot")}
          >
            S
          </button>
          <button
            className="btn btn-sm"
            onClick={() => setShowConfig(!showConfig)}
            title={t("chart.configure")}
          >
            C
          </button>
          <button
            className="btn btn-sm"
            onClick={() => onClose(chart.id)}
            title={t("chart.close")}
          >
            x
          </button>
        </div>
      </div>

      {showConfig && (
        <ChartConfig
          chart={chart}
          onChange={(patch) => onChange(chart.id, patch)}
          onResetView={() =>
            onChange(chart.id, {
              timeRangeStartMs: null,
              timeRangeEndMs: null,
              followLatest: chart.timeViewMode === "live",
            })
          }
        />
      )}

      <div className="chart-body">
        <LiveChart
          ref={chartRef}
          channels={chart.channels}
          timeWindow={chart.timeWindow}
          title={chart.title}
          yMin={chart.yMin ?? undefined}
          yMax={chart.yMax ?? undefined}
          timeViewMode={chart.timeViewMode}
          followLatest={chart.followLatest}
          timeRangeStartMs={chart.timeRangeStartMs}
          timeRangeEndMs={chart.timeRangeEndMs}
          onViewChange={(patch) => onChange(chart.id, patch)}
          onResetView={() =>
            onChange(chart.id, {
              timeRangeStartMs: null,
              timeRangeEndMs: null,
              followLatest: chart.timeViewMode === "live",
            })
          }
        />
      </div>
    </div>
  );
}
