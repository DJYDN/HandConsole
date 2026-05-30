export interface ImuData {
  roll: number;
  pitch: number;
  yaw: number;
}

export interface DerivedData {
  finger_angles: number[];
  wrist_orientation: number[];
}

export interface QualityFlags {
  dropped: boolean;
  parse_ok: boolean;
  signal_ok: boolean;
}

export interface SensorFrame {
  timestamp_ms: number;
  frame_id: number;
  source_type: "Serial" | "Ble" | "Simulator";
  connection_id: string;
  raw_channels: number[];
  filtered_channels: number[];
  imu: ImuData;
  derived: DerivedData;
  quality: QualityFlags;
}
