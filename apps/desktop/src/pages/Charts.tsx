import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import ReactGridLayout, { useContainerWidth } from "react-grid-layout";
import type { Layout } from "react-grid-layout";
import "react-grid-layout/css/styles.css";
import "react-resizable/css/styles.css";
import { invoke } from "@tauri-apps/api/core";
import ChartPanel from "../components/charts/ChartPanel";
import { useLayoutStore, type ChartLayoutEntry, normalizeChartLayout } from "../stores/layoutStore";
import type { ChartChannel } from "../components/charts/LiveChart";
import "./Charts.css";

const DEFAULT_W = 6;
const DEFAULT_H = 15;
const MIN_W = 3;
const MIN_H = 10;
const GRID_COLS = 12;
const GRID_ROW_HEIGHT = 10;
const MARGIN_X = 6;
const MARGIN_Y = 6;

interface Divider {
  type: "v" | "h";
  pairs: { itemA: string; itemB: string }[];
  left: number;
  top: number;
  width: number;
  height: number;
}

export default function Charts() {
  const chartLayouts = useLayoutStore((s) => s.chartLayouts);
  const layoutLoaded = useLayoutStore((s) => s.layoutLoaded);
  const updateChartLayout = useLayoutStore((s) => s.updateChartLayout);
  const { width, containerRef, mounted } = useContainerWidth();

  const [containerHeight, setContainerHeight] = useState(0);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Restore layout from backend on mount
  useEffect(() => {
    if (layoutLoaded) return;
    invoke<string>("get_workspace_layout")
      .then((json) => {
        const parsed = JSON.parse(json) as { dock_layout?: string };
        if (parsed.dock_layout) {
          const saved = JSON.parse(parsed.dock_layout) as ChartLayoutEntry[];
          if (Array.isArray(saved) && saved.length > 0) {
            useLayoutStore.setState({ chartLayouts: saved.map(normalizeChartLayout) });
          }
        }
      })
      .catch(() => {})
      .finally(() => useLayoutStore.getState().markLoaded());
  }, [layoutLoaded]);

  // Debounced save to backend
  const debouncedSave = useCallback(() => {
    if (!layoutLoaded) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const charts = useLayoutStore.getState().chartLayouts;
      const dockLayout = JSON.stringify(charts);
      invoke("save_workspace_layout", {
        layoutJson: JSON.stringify({
          dock_layout: dockLayout,
          active_page: "charts",
        }),
      }).catch(() => {});
    }, 2000);
  }, [layoutLoaded]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    setContainerHeight(el.clientHeight);
    const ro = new ResizeObserver(([entry]) => {
      setContainerHeight(entry.contentRect.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [mounted, containerRef]);

  useEffect(() => {
    if (!layoutLoaded) return;
    debouncedSave();
  }, [chartLayouts, debouncedSave, layoutLoaded]);

  const totalRows = useMemo(() => {
    if (chartLayouts.length === 0) return 0;
    return Math.max(...chartLayouts.map((c) => (c.y ?? 0) + (c.h ?? DEFAULT_H)));
  }, [chartLayouts]);

  const dynamicRowHeight = useMemo(() => {
    if (totalRows <= 0 || containerHeight <= 0) return GRID_ROW_HEIGHT;
    const marginTotal = MARGIN_Y * (totalRows - 1);
    const available = containerHeight - marginTotal;
    return Math.max(4, available / totalRows);
  }, [totalRows, containerHeight]);

  const dividers = useMemo(() => {
    if (!mounted || width <= 0) return [] as Divider[];
    const colWidth = (width - MARGIN_X * (GRID_COLS - 1)) / GRID_COLS;
    const rh = dynamicRowHeight;
    const result: Divider[] = [];

    for (let i = 0; i < chartLayouts.length; i++) {
      for (let j = i + 1; j < chartLayouts.length; j++) {
        const a = chartLayouts[i];
        const b = chartLayouts[j];
        const ax = a.x ?? 0, ay = a.y ?? 0, aw = a.w ?? DEFAULT_W, ah = a.h ?? DEFAULT_H;
        const bx = b.x ?? 0, by = b.y ?? 0, bw = b.w ?? DEFAULT_W, bh = b.h ?? DEFAULT_H;

        if (ay === by && ah === bh && bx === ax + aw) {
          result.push({
            type: "v",
            pairs: [{ itemA: a.id, itemB: b.id }],
            left: (colWidth + MARGIN_X) * (ax + aw) - MARGIN_X / 2,
            top: (rh + MARGIN_Y) * ay,
            width: MARGIN_X,
            height: rh * ah + Math.max(0, ah - 1) * MARGIN_Y,
          });
        } else if (ax === bx && aw === bw && by === ay + ah) {
          result.push({
            type: "h",
            pairs: [{ itemA: a.id, itemB: b.id }],
            left: (colWidth + MARGIN_X) * ax,
            top: (rh + MARGIN_Y) * (ay + ah) - MARGIN_Y / 2,
            width: colWidth * aw + Math.max(0, aw - 1) * MARGIN_X,
            height: MARGIN_Y,
          });
        }
      }
    }
    return result;
  }, [chartLayouts, width, dynamicRowHeight, mounted]);

  const handleDividerMouseDown = useCallback(
    (divider: Divider, e: React.MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const colWidth = (width - MARGIN_X * (GRID_COLS - 1)) / GRID_COLS;
      const colUnit = colWidth + MARGIN_X;
      const rowUnit = dynamicRowHeight + MARGIN_Y;
      const pair = divider.pairs[0];

      const startLayouts = useLayoutStore.getState().chartLayouts;
      const startA = startLayouts.find((c) => c.id === pair.itemA);
      const startB = startLayouts.find((c) => c.id === pair.itemB);
      if (!startA || !startB) return;
      const startWA = startA.w ?? DEFAULT_W;
      const startWB = startB.w ?? DEFAULT_W;
      const startHA = startA.h ?? DEFAULT_H;
      const startHB = startB.h ?? DEFAULT_H;
      const startXA = startA.x ?? 0;
      const startYA = startA.y ?? 0;

      const handleMouseMove = (moveEvent: MouseEvent) => {
        if (divider.type === "v") {
          const deltaW = Math.round((moveEvent.clientX - startX) / colUnit);
          if (deltaW === 0) return;
          const newWA = Math.max(MIN_W, startWA + deltaW);
          const newWB = startWA + startWB - newWA;
          if (newWB < MIN_W) return;
          useLayoutStore.setState((s) => ({
            chartLayouts: s.chartLayouts.map((c) => {
              if (c.id === pair.itemA) return { ...c, w: newWA };
              if (c.id === pair.itemB) return { ...c, x: startXA + newWA, w: newWB };
              return c;
            }),
          }));
        } else {
          const deltaH = Math.round((moveEvent.clientY - startY) / rowUnit);
          if (deltaH === 0) return;
          const newHA = Math.max(MIN_H, startHA + deltaH);
          const newHB = startHA + startHB - newHA;
          if (newHB < MIN_H) return;
          useLayoutStore.setState((s) => ({
            chartLayouts: s.chartLayouts.map((c) => {
              if (c.id === pair.itemA) return { ...c, h: newHA };
              if (c.id === pair.itemB) return { ...c, y: startYA + newHA, h: newHB };
              return c;
            }),
          }));
        }
      };

      const handleMouseUp = () => {
        document.removeEventListener("mousemove", handleMouseMove);
        document.removeEventListener("mouseup", handleMouseUp);
        debouncedSave();
      };

      document.addEventListener("mousemove", handleMouseMove);
      document.addEventListener("mouseup", handleMouseUp);
    },
    [width, dynamicRowHeight, debouncedSave]
  );

  const removeChart = useCallback((id: string) => {
    useLayoutStore.setState((s) => ({
      chartLayouts: s.chartLayouts.filter((c) => c.id !== id),
    }));
    debouncedSave();
  }, [debouncedSave]);

  const updateChannels = useCallback((id: string, channels: ChartChannel[]) => {
    updateChartLayout(id, { channels });
  }, [updateChartLayout]);

  const updateChart = useCallback((id: string, patch: Partial<ChartLayoutEntry>) => {
    updateChartLayout(id, patch);
  }, [updateChartLayout]);

  const handleLayoutChange = useCallback((layout: Layout) => {
    useLayoutStore.setState((s) => ({
      chartLayouts: s.chartLayouts.map((chart) => {
        const item = layout.find((l) => l.i === chart.id);
        if (!item) return chart;
        return { ...chart, x: item.x, y: item.y, w: item.w, h: item.h };
      }),
    }));
    debouncedSave();
  }, [debouncedSave]);

  const rglLayout = useMemo<Layout>(
    () =>
      chartLayouts.map((c) => ({
        i: c.id,
        x: c.x ?? 0,
        y: c.y ?? 0,
        w: c.w ?? DEFAULT_W,
        h: c.h ?? DEFAULT_H,
        minW: c.minW ?? MIN_W,
        minH: c.minH ?? MIN_H,
      })),
    [chartLayouts]
  );

  return (
    <div className="charts-content">
      <div ref={containerRef} className="charts-grid-container">
        {chartLayouts.length === 0 ? (
          <div className="charts-empty">
            <p>No charts yet. Use the toolbar above to add charts.</p>
          </div>
        ) : (
          mounted && (
            <>
              <ReactGridLayout
                className="charts-grid-layout"
                layout={rglLayout}
                width={width}
                gridConfig={{
                  cols: GRID_COLS,
                  rowHeight: dynamicRowHeight,
                  margin: [MARGIN_X, MARGIN_Y],
                  containerPadding: [0, 0],
                }}
                dragConfig={{
                  enabled: true,
                  handle: ".chart-panel-header",
                  cancel: "button",
                }}
                resizeConfig={{
                  enabled: false,
                }}
                onLayoutChange={handleLayoutChange}
              >
                {chartLayouts.map((chart) => (
                  <div key={chart.id} className="chart-grid-item">
                    <ChartPanel
                      chart={chart}
                      onClose={removeChart}
                      onChange={(id, patch) => {
                        if (patch.channels) {
                          updateChannels(id, patch.channels);
                          return;
                        }
                        updateChart(id, patch);
                      }}
                    />
                  </div>
                ))}
              </ReactGridLayout>
              {dividers.map((d) => (
                <div
                  key={`div-${d.type}-${d.pairs[0].itemA}-${d.pairs[0].itemB}`}
                  className={`chart-divider chart-divider-${d.type}`}
                  style={{
                    left: d.left,
                    top: d.top,
                    width: d.width,
                    height: d.height,
                  }}
                  onMouseDown={(e) => handleDividerMouseDown(d, e)}
                />
              ))}
            </>
          )
        )}
      </div>
    </div>
  );
}
