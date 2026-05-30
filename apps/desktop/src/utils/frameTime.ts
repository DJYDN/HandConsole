import type { SensorFrame } from "../types/frame";

export function getRelativeTimestampMs(frame: SensorFrame, originMs: number | null): number {
  if (frame.source_type === "Simulator") {
    return frame.timestamp_ms;
  }
  if (originMs == null) {
    return 0;
  }
  return Math.max(0, frame.timestamp_ms - originMs);
}
