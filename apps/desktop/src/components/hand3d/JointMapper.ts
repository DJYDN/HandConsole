/**
 * Maps raw sensor values and IMU data to finger joint angles.
 *
 * Sensor → joint flow:
 *   raw_channels[0..4] → normalize → scale → finger MCP angles (radians)
 *   MCP → PIP: pip_ratio × MCP
 *   PIP → DIP: dip_ratio × PIP
 *   IMU roll/pitch/yaw → wrist orientation (radians)
 *
 * All angles are in radians for direct use with THREE.Bone.rotation.
 */

import type { SensorFrame } from "../../types/frame";

// ── Finger joint output ──

export interface FingerAngles {
  /** MCP (metacarpophalangeal / proximal) angle in radians */
  mcp: number;
  /** PIP (proximal interphalangeal / middle) angle in radians */
  pip: number;
  /** DIP (distal interphalangeal) angle in radians */
  dip: number;
}

export interface HandPose {
  finger: FingerAngles[]; // 5 elements: [thumb, index, middle, ring, pinky]
  wrist: [number, number, number]; // [roll, pitch, yaw] radians
}

// ── Constants ──

/** Default maximum MCP angle in radians (~75 degrees, thumb ~60) */
const DEFAULT_MCP_MAX = 75 * (Math.PI / 180);
/** PIP follows MCP by this ratio */
const DEFAULT_PIP_RATIO = 0.72;
/** DIP follows PIP by this ratio */
const DEFAULT_DIP_RATIO = 0.55;
/** IMU roll scale factor */
const IMU_ROLL_SCALE = (Math.PI / 180) * 1.5;

// ── Mapping ──

/**
 * Normalize a sensor value from [sensorMin, sensorMax] → [0, 1].
 * Default range is 0..1023 (simulator output).
 */
export function normalizeChannel(
  value: number,
  min = 0,
  max = 1023,
): number {
  if (max <= min) return 0;
  return Math.max(0, Math.min(1, (value - min) / (max - min)));
}

/**
 * Compute finger MCP angle from a normalized sensor value.
 * Maps [0, 1] → [0, maxAngle].
 */
export function computeMcpAngle(normalized: number, maxAngle = DEFAULT_MCP_MAX): number {
  return normalized * maxAngle;
}

/**
 * Derive PIP and DIP angles from MCP using fixed ratios.
 * PIP = ratio × MCP (default 0.72)
 * DIP = ratio × PIP (default 0.55)
 */
export function deriveJointAngles(
  mcp: number,
  pipRatio = DEFAULT_PIP_RATIO,
  dipRatio = DEFAULT_DIP_RATIO,
): { pip: number; dip: number } {
  const pip = mcp * pipRatio;
  const dip = pip * dipRatio;
  return { pip, dip };
}

/**
 * Convert IMU data to wrist orientation.
 *
 * roll  → rotation around Z (palm tilt)
 * pitch → rotation around X (palm flexion)
 * yaw   → rotation around Y (palm direction)
 */
export function computeWristOrientation(
  roll: number,
  pitch: number,
  yaw: number,
): [number, number, number] {
  return [
    pitch * IMU_ROLL_SCALE,
    yaw * IMU_ROLL_SCALE,
    roll * IMU_ROLL_SCALE,
  ];
}

// ── Main entry point ──

export interface MappingParams {
  sensorMin?: number[];
  sensorMax?: number[];
  mcpMaxDeg?: number[];
  pipRatio?: number[];
  dipRatio?: number[];
}

const DEFAULT_PARAMS: Required<MappingParams> = {
  sensorMin: [0, 0, 0, 0, 0],
  sensorMax: [1023, 1023, 1023, 1023, 1023],
  mcpMaxDeg: [60, 75, 75, 75, 75],
  pipRatio: [0.50, 0.72, 0.72, 0.72, 0.72],
  dipRatio: [0.55, 0.55, 0.55, 0.55, 0.55],
};

/**
 * Map a SensorFrame to a complete HandPose (finger angles + wrist).
 *
 * @param frame - The sensor frame
 * @param params - Optional calibration parameters (default sensor range 0..1023)
 * @returns HandPose with 5 finger entries + wrist orientation
 */
export function frameToHandPose(
  frame: SensorFrame,
  params?: MappingParams,
): HandPose {
  const p = { ...DEFAULT_PARAMS, ...params };
  const channels = frame.raw_channels;

  const finger: FingerAngles[] = [];
  for (let i = 0; i < 5; i++) {
    const raw = channels[i] ?? 0;
    const norm = normalizeChannel(raw, p.sensorMin[i], p.sensorMax[i]);
    const mcpMaxRad = p.mcpMaxDeg[i] * (Math.PI / 180);
    const mcp = computeMcpAngle(norm, mcpMaxRad);
    const { pip, dip } = deriveJointAngles(mcp, p.pipRatio[i], p.dipRatio[i]);
    finger.push({ mcp, pip, dip });
  }

  const wrist = computeWristOrientation(
    frame.imu.roll,
    frame.imu.pitch,
    frame.imu.yaw,
  );

  return { finger, wrist };
}
