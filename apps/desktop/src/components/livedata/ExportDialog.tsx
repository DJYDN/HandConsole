import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useStreamStore } from "../../stores/streamStore";
import "./ExportDialog.css";

interface ExportDialogProps {
  onClose: () => void;
}

export default function ExportDialog({ onClose }: ExportDialogProps) {
  const frames = useStreamStore((s) => s.frames);
  const [range, setRange] = useState<"all" | "recent">("all");
  const [recentCount, setRecentCount] = useState(500);
  const [bom, setBom] = useState(true);
  const [includeMeta, setIncludeMeta] = useState(true);
  const [status, setStatus] = useState("");

  const handleExport = async () => {
    try {
      setStatus("Exporting...");
      const exportFrames =
        range === "recent" ? frames.slice(-recentCount) : frames;

      await invoke("export_csv", {
        framesJson: JSON.stringify(exportFrames),
        options: {
          utf8_bom: bom,
          include_metadata: includeMeta,
        },
      });
      setStatus("Export complete!");
      setTimeout(onClose, 1500);
    } catch (e) {
      setStatus(`Export failed: ${e}`);
    }
  };

  return (
    <div className="export-overlay" onClick={onClose}>
      <div className="export-dialog" onClick={(e) => e.stopPropagation()}>
        <h3>Export CSV</h3>

        <div className="export-section">
          <label>
            <input
              type="radio"
              name="range"
              checked={range === "all"}
              onChange={() => setRange("all")}
            />
            All frames ({frames.length})
          </label>
          <label>
            <input
              type="radio"
              name="range"
              checked={range === "recent"}
              onChange={() => setRange("recent")}
            />
            Last{" "}
            <input
              type="number"
              className="recent-input"
              value={recentCount}
              min={1}
              max={frames.length}
              onChange={(e) => setRecentCount(Number(e.target.value))}
            />{" "}
            frames
          </label>
        </div>

        <div className="export-section">
          <label>
            <input
              type="checkbox"
              checked={bom}
              onChange={(e) => setBom(e.target.checked)}
            />
            UTF-8 BOM (recommended for Excel)
          </label>
          <label>
            <input
              type="checkbox"
              checked={includeMeta}
              onChange={(e) => setIncludeMeta(e.target.checked)}
            />
            Include metadata header
          </label>
        </div>

        <div className="export-actions">
          <button className="btn btn-primary" onClick={handleExport}>
            Export
          </button>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
        </div>

        {status && <p className="export-status">{status}</p>}
      </div>
    </div>
  );
}
