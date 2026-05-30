import { create } from "zustand";
import type { ChartChannel } from "../components/charts/LiveChart";

export type ChartTimeViewMode = "full" | "live";

export interface ChartLayoutEntry {
  id: string;
  title: string;
  channels: ChartChannel[];
  timeWindow: number;
  timeViewMode: ChartTimeViewMode;
  followLatest: boolean;
  timeRangeStartMs: number | null;
  timeRangeEndMs: number | null;
  yMin: number | null;
  yMax: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

interface LayoutState {
  sidebarWidth: number;
  setSidebarWidth: (w: number) => void;
  chartLayouts: ChartLayoutEntry[];
  setChartLayouts: (layouts: ChartLayoutEntry[]) => void;
  updateChartLayout: (id: string, patch: Partial<ChartLayoutEntry>) => void;
  layoutLoaded: boolean;
  markLoaded: () => void;
}

export function normalizeChartLayout(layout: ChartLayoutEntry): ChartLayoutEntry {
  return {
    ...layout,
    timeViewMode: layout.timeViewMode ?? "full",
    followLatest: layout.followLatest ?? false,
    timeRangeStartMs: layout.timeRangeStartMs ?? null,
    timeRangeEndMs: layout.timeRangeEndMs ?? null,
    yMin: layout.yMin ?? null,
    yMax: layout.yMax ?? null,
  };
}

export const useLayoutStore = create<LayoutState>((set) => ({
  sidebarWidth: 56,
  setSidebarWidth: (w) => set({ sidebarWidth: w }),
  chartLayouts: [],
  setChartLayouts: (layouts) =>
    set({ chartLayouts: layouts.map(normalizeChartLayout) }),
  updateChartLayout: (id, patch) =>
    set((state) => ({
      chartLayouts: state.chartLayouts.map((layout) =>
        layout.id === id ? normalizeChartLayout({ ...layout, ...patch }) : layout
      ),
    })),
  layoutLoaded: false,
  markLoaded: () => set({ layoutLoaded: true }),
}));
