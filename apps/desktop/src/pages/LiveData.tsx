import { useState, useCallback } from "react";
import DataTable from "../components/livedata/DataTable";
import ColumnConfig from "../components/livedata/ColumnConfig";
import ExportDialog from "../components/livedata/ExportDialog";
import { useStreamStore } from "../stores/streamStore";
import { useLiveDataViewStore } from "../stores/liveDataViewStore";
import "./LiveData.css";

export default function LiveData() {
  const { paused, setPaused, clearFrames, frames } = useStreamStore();
  const [showExport, setShowExport] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const columnVis = useLiveDataViewStore((s) => s.columnVisibility);
  const setColumnVisibility = useLiveDataViewStore((s) => s.setColumnVisibility);

  const handlePauseToggle = useCallback(() => {
    setPaused(!paused);
  }, [paused, setPaused]);

  return (
    <div className="page livedata-page">
      <div className="livedata-toolbar">
        <h2>Live Data</h2>
        <div className="toolbar-actions">
          <span className="frame-count">{frames.length} frames</span>
          {paused && <span className="paused-badge">PAUSED</span>}
          <button className="btn btn-sm" onClick={handlePauseToggle}>
            {paused ? "Resume" : "Pause"}
          </button>
          <button className="btn btn-sm" onClick={clearFrames}>
            Clear
          </button>
          <button className="btn btn-sm" onClick={() => setShowColumns(!showColumns)}>
            Columns
          </button>
          <button
            className="btn btn-sm btn-primary"
            onClick={() => setShowExport(true)}
            disabled={frames.length === 0}
          >
            Export CSV
          </button>
        </div>
      </div>

      {showColumns && (
        <ColumnConfig visibility={columnVis} onChange={setColumnVisibility} />
      )}

      <DataTable columnVisibility={columnVis} />

      {showExport && <ExportDialog onClose={() => setShowExport(false)} />}
    </div>
  );
}
