import { create } from "zustand";

const STORAGE_KEY = "handconsole-live-data-columns";

export const DEFAULT_COLUMN_VISIBILITY: Record<string, boolean> = {
  frame_id: true,
  timestamp_ms: true,
  raw_ch1: true,
  raw_ch2: true,
  raw_ch3: true,
  raw_ch4: true,
  raw_ch5: true,
  imu_roll: true,
  imu_pitch: true,
  imu_yaw: true,
  finger_1: false,
  finger_2: false,
  finger_3: false,
  finger_4: false,
  finger_5: false,
};

interface LiveDataViewState {
  columnVisibility: Record<string, boolean>;
  followLatest: boolean;
  scrollTop: number;
  setColumnVisibility: (visibility: Record<string, boolean>) => void;
  setFollowLatest: (followLatest: boolean) => void;
  setScrollTop: (scrollTop: number) => void;
  resetScrollState: () => void;
}

function loadVisibility() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_COLUMN_VISIBILITY;
    return { ...DEFAULT_COLUMN_VISIBILITY, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_COLUMN_VISIBILITY;
  }
}

function saveVisibility(visibility: Record<string, boolean>) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(visibility));
  } catch {
    // ignore storage failures
  }
}

export const useLiveDataViewStore = create<LiveDataViewState>((set) => ({
  columnVisibility: loadVisibility(),
  followLatest: true,
  scrollTop: 0,
  setColumnVisibility: (visibility) => {
    const next = {
      ...visibility,
      frame_id: true,
      timestamp_ms: true,
    };
    saveVisibility(next);
    set({ columnVisibility: next });
  },
  setFollowLatest: (followLatest) => set({ followLatest }),
  setScrollTop: (scrollTop) => set({ scrollTop }),
  resetScrollState: () => set({ followLatest: true, scrollTop: 0 }),
}));
