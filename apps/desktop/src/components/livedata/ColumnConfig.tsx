import "./ColumnConfig.css";

const ALL_COLUMNS = [
  { id: "frame_id", label: "Frame ID", defaultVisible: true, locked: true },
  { id: "timestamp_ms", label: "Timestamp", defaultVisible: true, locked: true },
  { id: "raw_ch1", label: "Raw CH1", defaultVisible: true },
  { id: "raw_ch2", label: "Raw CH2", defaultVisible: true },
  { id: "raw_ch3", label: "Raw CH3", defaultVisible: true },
  { id: "raw_ch4", label: "Raw CH4", defaultVisible: true },
  { id: "raw_ch5", label: "Raw CH5", defaultVisible: true },
  { id: "imu_roll", label: "IMU Roll", defaultVisible: true },
  { id: "imu_pitch", label: "IMU Pitch", defaultVisible: true },
  { id: "imu_yaw", label: "IMU Yaw", defaultVisible: true },
  { id: "finger_1", label: "Finger 1", defaultVisible: false },
  { id: "finger_2", label: "Finger 2", defaultVisible: false },
  { id: "finger_3", label: "Finger 3", defaultVisible: false },
  { id: "finger_4", label: "Finger 4", defaultVisible: false },
  { id: "finger_5", label: "Finger 5", defaultVisible: false },
];

interface ColumnConfigProps {
  visibility: Record<string, boolean>;
  onChange: (vis: Record<string, boolean>) => void;
}

export default function ColumnConfig({ visibility, onChange }: ColumnConfigProps) {
  const toggle = (id: string) => {
    onChange({ ...visibility, [id]: !visibility[id] });
  };

  const showAll = () => {
    const all: Record<string, boolean> = {};
    ALL_COLUMNS.forEach((c) => (all[c.id] = true));
    onChange(all);
  };

  const hideAll = () => {
    const all: Record<string, boolean> = {};
    ALL_COLUMNS.forEach((c) => (all[c.id] = c.locked ? true : false));
    onChange(all);
  };

  return (
    <div className="column-config">
      <div className="config-actions">
        <button className="btn btn-sm" onClick={showAll}>All</button>
        <button className="btn btn-sm" onClick={hideAll}>None</button>
      </div>
      {ALL_COLUMNS.map((col) => (
        <label key={col.id} className="config-item">
          <input
            type="checkbox"
            checked={visibility[col.id] ?? col.defaultVisible}
            onChange={() => toggle(col.id)}
            disabled={col.locked}
          />
          <span>{col.label}</span>
        </label>
      ))}
    </div>
  );
}
