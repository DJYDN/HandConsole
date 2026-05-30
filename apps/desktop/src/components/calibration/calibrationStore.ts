import { create } from "zustand";
import type { MappingParams } from "../hand3d/JointMapper";

export interface CapturedPose {
  /** Per-channel raw sensor averages, length = channel count */
  channels: number[];
}

export interface CalibrationState {
  currentStep: number;
  handedness: "left" | "right";
  capturedRest: CapturedPose | null;
  capturedOpen: CapturedPose | null;
  capturedFist: CapturedPose | null;
  mappingParams: MappingParams;
  imuZero: { roll: number; pitch: number; yaw: number };

  setStep: (step: number) => void;
  nextStep: () => void;
  prevStep: () => void;
  setHandedness: (h: "left" | "right") => void;
  setCapturedRest: (pose: CapturedPose) => void;
  setCapturedOpen: (pose: CapturedPose) => void;
  setCapturedFist: (pose: CapturedPose) => void;
  setMappingParams: (params: MappingParams) => void;
  setImuZero: (zero: { roll: number; pitch: number; yaw: number }) => void;
  reset: () => void;
}

const INITIAL_MAPPING: MappingParams = {
  sensorMin: [0, 0, 0, 0, 0],
  sensorMax: [1023, 1023, 1023, 1023, 1023],
  mcpMaxDeg: [60, 75, 75, 75, 75],
  pipRatio: [0.50, 0.72, 0.72, 0.72, 0.72],
  dipRatio: [0.55, 0.55, 0.55, 0.55, 0.55],
};

const INITIAL_STATE = {
  currentStep: 0,
  handedness: "right" as const,
  capturedRest: null,
  capturedOpen: null,
  capturedFist: null,
  mappingParams: { ...INITIAL_MAPPING },
  imuZero: { roll: 0, pitch: 0, yaw: 0 },
};

const STEPS_TOTAL = 7; // 0-indexed: 0..7 = 8 steps

export const useCalibrationStore = create<CalibrationState>((set) => ({
  ...INITIAL_STATE,

  setStep: (step) => set({ currentStep: Math.max(0, Math.min(step, STEPS_TOTAL)) }),

  nextStep: () =>
    set((s) => ({ currentStep: Math.min(s.currentStep + 1, STEPS_TOTAL) })),

  prevStep: () =>
    set((s) => ({ currentStep: Math.max(s.currentStep - 1, 0) })),

  setHandedness: (h) => set({ handedness: h }),
  setCapturedRest: (pose) => set({ capturedRest: pose }),
  setCapturedOpen: (pose) => set({ capturedOpen: pose }),
  setCapturedFist: (pose) => set({ capturedFist: pose }),
  setMappingParams: (params) => set({ mappingParams: params }),
  setImuZero: (zero) => set({ imuZero: zero }),
  reset: () => set({ ...INITIAL_STATE, mappingParams: { ...INITIAL_MAPPING } }),
}));
