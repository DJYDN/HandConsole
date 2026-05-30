import { create } from "zustand";
import type { SensorFrame } from "../types/frame";

const MAX_BUFFER = 500;
const MAX_CHART_HISTORY = 100000;

interface StreamState {
  sampleRate: number;
  frameCount: number;
  droppedFrames: number;
  bufferUsage: number;
  isStreaming: boolean;
  paused: boolean;
  frames: SensorFrame[];
  chartFrames: SensorFrame[];
  chartOriginMs: number | null;
  chartSessionKey: string | null;
  isRecording: boolean;
  recordingName: string;
  playbackMode: boolean;
  setStats: (rate: number, count: number, dropped: number) => void;
  setBufferUsage: (pct: number) => void;
  setStreaming: (active: boolean) => void;
  addFrame: (frame: SensorFrame) => void;
  clearFrames: () => void;
  resetChartSession: (sessionKey?: string | null) => void;
  setPaused: (paused: boolean) => void;
  setRecording: (active: boolean, name?: string) => void;
  setPlaybackMode: (active: boolean) => void;
}

export const useStreamStore = create<StreamState>((set, get) => ({
  sampleRate: 0,
  frameCount: 0,
  droppedFrames: 0,
  bufferUsage: 0,
  isStreaming: false,
  paused: false,
  frames: [],
  chartFrames: [],
  chartOriginMs: null,
  chartSessionKey: null,
  isRecording: false,
  recordingName: "",
  playbackMode: false,

  setStats: (rate, count, dropped) =>
    set({ sampleRate: rate, frameCount: count, droppedFrames: dropped }),

  setBufferUsage: (pct) => set({ bufferUsage: pct }),

  setStreaming: (active) => set({ isStreaming: active }),

  addFrame: (frame) => {
    const { frames, paused, chartFrames, chartOriginMs } = get();
    const nextFrames = paused
      ? frames
      : frames.length >= MAX_BUFFER
        ? [...frames.slice(1), frame]
        : [...frames, frame];
    const nextChartFrames = chartFrames.length >= MAX_CHART_HISTORY
      ? [...chartFrames.slice(1), frame]
      : [...chartFrames, frame];
    const nextOrigin = chartOriginMs ?? (frame.source_type === "Simulator" ? 0 : frame.timestamp_ms);
    set({
      frames: nextFrames,
      chartFrames: nextChartFrames,
      chartOriginMs: nextOrigin,
    });
  },

  clearFrames: () => set({
    frames: [],
    chartFrames: [],
    chartOriginMs: null,
    frameCount: 0,
  }),

  resetChartSession: (sessionKey) =>
    set({
      frames: [],
      chartFrames: [],
      chartOriginMs: null,
      chartSessionKey: sessionKey ?? null,
      frameCount: 0,
      droppedFrames: 0,
      bufferUsage: 0,
    }),

  setPaused: (paused) => set({ paused }),
  setRecording: (active, name) =>
    set({ isRecording: active, recordingName: name ?? "" }),
  setPlaybackMode: (active) => set({ playbackMode: active }),
}));
