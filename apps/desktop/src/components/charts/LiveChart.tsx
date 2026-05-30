import { useEffect, useRef, useMemo, forwardRef, useImperativeHandle } from "react";
import * as echarts from "echarts";
import { useStreamStore } from "../../stores/streamStore";
import type { ChartLayoutEntry } from "../../stores/layoutStore";
import type { SensorFrame } from "../../types/frame";
import { getRelativeTimestampMs } from "../../utils/frameTime";

export interface ChartChannel {
  key: string;
  label: string;
  color: string;
  visible: boolean;
}

interface LiveChartProps {
  channels: ChartChannel[];
  timeWindow: number;
  title: string;
  yMin?: number;
  yMax?: number;
  timeViewMode: ChartLayoutEntry["timeViewMode"];
  followLatest: boolean;
  timeRangeStartMs: number | null;
  timeRangeEndMs: number | null;
  onViewChange: (patch: Partial<ChartLayoutEntry>) => void;
  onResetView: () => void;
}

export interface LiveChartHandle {
  getScreenshot: () => string | null;
}

const DEFAULT_COLORS = [
  "#3BA4FF", "#42C97A", "#FFB020", "#FF5C5C", "#C084FC",
  "#F97316", "#06B6D4", "#EC4899", "#84CC16", "#6366F1",
];

const LIVE_RANGE_MIN_MS = 1000;
const FOLLOW_TOLERANCE_MS = 250;

function getChartTheme() {
  const theme = document.documentElement.getAttribute("data-theme");
  const light = theme === "light";
  return {
    title: light ? "#64748B" : "#8B949E",
    axisLabel: light ? "#64748B" : "#8B949E",
    axisLine: light ? "rgba(15, 23, 42, 0.28)" : "rgba(203, 213, 225, 0.28)",
    xSplit: light ? "rgba(15, 23, 42, 0.08)" : "rgba(148, 163, 184, 0.08)",
    ySplit: light ? "rgba(15, 23, 42, 0.12)" : "rgba(148, 163, 184, 0.14)",
  };
}

const LiveChart = forwardRef<LiveChartHandle, LiveChartProps>(function LiveChart({
  channels,
  timeWindow,
  title,
  yMin,
  yMax,
  timeViewMode,
  followLatest,
  timeRangeStartMs,
  timeRangeEndMs,
  onViewChange,
  onResetView,
}, ref) {
  const chartRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<echarts.ECharts | null>(null);
  const chartFrames = useStreamStore((s) => s.chartFrames);
  const chartOriginMs = useStreamStore((s) => s.chartOriginMs);
  const viewModeRef = useRef(timeViewMode);
  const maxElapsedRef = useRef(0);
  const onViewChangeRef = useRef(onViewChange);
  const onResetViewRef = useRef(onResetView);

  useImperativeHandle(ref, () => ({
    getScreenshot: () => instanceRef.current?.getDataURL({ type: "png" }) ?? null,
  }));

  useEffect(() => {
    viewModeRef.current = timeViewMode;
    onViewChangeRef.current = onViewChange;
    onResetViewRef.current = onResetView;
  }, [onResetView, onViewChange, timeViewMode]);

  const visibleChannels = useMemo(
    () => channels.filter((c) => c.visible),
    [channels]
  );

  const { series, maxElapsedMs } = useMemo(() => {
    const data = new Map<string, [number, number][]>();
    let maxElapsed = 0;

    for (const channel of visibleChannels) {
      data.set(channel.key, []);
    }

    for (const frame of chartFrames) {
      const elapsedMs = getRelativeTimestampMs(frame, chartOriginMs);
      maxElapsed = Math.max(maxElapsed, elapsedMs);

      for (let i = 0; i < visibleChannels.length; i += 1) {
        const channel = visibleChannels[i];
        const value = getChannelValue(frame, channel.key);
        if (value == null) continue;
        data.get(channel.key)?.push([elapsedMs / 1000, value]);
      }
    }

    return {
      series: visibleChannels.map((channel, index) => ({
        name: channel.label,
        type: "line" as const,
        data: data.get(channel.key) ?? [],
        smooth: true,
        symbol: "none" as const,
        lineStyle: {
          color: channel.color || DEFAULT_COLORS[index % DEFAULT_COLORS.length],
          width: 1.5,
        },
      })),
      maxElapsedMs: maxElapsed,
    };
  }, [chartFrames, chartOriginMs, visibleChannels]);

  maxElapsedRef.current = maxElapsedMs;

  useEffect(() => {
    if (!chartRef.current) return;

    const instance = echarts.init(chartRef.current, undefined, {
      renderer: "canvas",
    });
    instanceRef.current = instance;

    const handleDataZoom = () => {
      const option = instance.getOption();
      const axis = Array.isArray(option.xAxis) ? option.xAxis[0] : option.xAxis;
      const minSeconds = typeof axis?.min === "number" ? axis.min : null;
      const maxSeconds = typeof axis?.max === "number" ? axis.max : null;
      if (minSeconds == null || maxSeconds == null) return;

      const startMs = Math.max(0, Math.round(minSeconds * 1000));
      const endMs = Math.max(0, Math.round(maxSeconds * 1000));
      const latest = maxElapsedRef.current;

      onViewChangeRef.current({
        timeRangeStartMs: startMs,
        timeRangeEndMs: endMs,
        followLatest: viewModeRef.current === "live" && latest - endMs <= FOLLOW_TOLERANCE_MS,
      });
    };

    const zr = instance.getZr();
    instance.on("datazoom", handleDataZoom);
    zr.on("dblclick", () => onResetViewRef.current());

    return () => {
      instance.off("datazoom", handleDataZoom);
      zr.off("dblclick");
      instance.dispose();
    };
  }, []);

  useEffect(() => {
    const instance = instanceRef.current;
    if (!instance) return;
    const theme = getChartTheme();

    const liveWindowMs = Math.max(LIVE_RANGE_MIN_MS, timeWindow * 1000);
    let rangeStartMs = timeRangeStartMs;
    let rangeEndMs = timeRangeEndMs;

    if (timeViewMode === "full") {
      rangeStartMs = timeRangeStartMs ?? 0;
      rangeEndMs = timeRangeEndMs ?? maxElapsedMs;
    } else if (followLatest || timeRangeStartMs == null || timeRangeEndMs == null) {
      rangeEndMs = maxElapsedMs;
      rangeStartMs = Math.max(0, rangeEndMs - liveWindowMs);
    }

    instance.setOption(
      {
        title: {
          text: title,
          left: "center",
          top: 4,
          textStyle: { fontSize: 11, color: theme.title },
        },
        tooltip: {
          trigger: "axis",
          textStyle: { fontSize: 11 },
        },
        legend: {
          bottom: 0,
          textStyle: { fontSize: 10, color: theme.axisLabel },
          data: visibleChannels.map((c) => c.label),
        },
        grid: {
          top: 28,
          bottom: 28,
          left: 8,
          right: 8,
        },
        xAxis: {
          type: "value",
          min: (rangeStartMs ?? 0) / 1000,
          max: (rangeEndMs ?? maxElapsedMs) / 1000,
          splitNumber: timeViewMode === "full" ? 4 : 5,
          axisLine: {
            lineStyle: {
              color: theme.axisLine,
              width: 1,
            },
          },
          axisTick: {
            show: false,
          },
          axisLabel: {
            fontSize: 10,
            color: theme.axisLabel,
            formatter: (v: number) => `${v.toFixed(0)}s`,
          },
          splitLine: {
            show: true,
            lineStyle: {
              color: theme.xSplit,
              width: 1,
              type: "dashed",
            },
          },
        },
        yAxis: {
          type: "value",
          min: yMin,
          max: yMax,
          splitNumber: 4,
          axisLine: {
            lineStyle: {
              color: theme.axisLine,
              width: 1,
            },
          },
          axisTick: {
            show: false,
          },
          axisLabel: { fontSize: 10, color: theme.axisLabel },
          splitLine: {
            show: true,
            lineStyle: {
              color: theme.ySplit,
              width: 1,
            },
          },
        },
        dataZoom: [
          {
            type: "inside",
            xAxisIndex: 0,
            zoomOnMouseWheel: true,
            moveOnMouseMove: true,
            moveOnMouseWheel: false,
            preventDefaultMouseMove: false,
          },
        ],
        series,
        animation: false,
      },
      { notMerge: false }
    );
  }, [
    followLatest,
    maxElapsedMs,
    series,
    timeRangeEndMs,
    timeRangeStartMs,
    timeViewMode,
    timeWindow,
    title,
    visibleChannels,
    yMax,
    yMin,
  ]);

  useEffect(() => {
    const observer = new ResizeObserver(() => {
      instanceRef.current?.resize();
    });
    if (chartRef.current) observer.observe(chartRef.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={chartRef}
      style={{ width: "100%", height: "100%", minHeight: 80 }}
    />
  );
});

export default LiveChart;

function getChannelValue(frame: SensorFrame, key: string): number | null {
  const rawMatch = key.match(/^raw_ch(\d+)$/);
  if (rawMatch) {
    const idx = parseInt(rawMatch[1], 10) - 1;
    const v = frame.raw_channels[idx];
    return v != null && !isNaN(v) ? v : null;
  }

  const filtMatch = key.match(/^filtered_ch(\d+)$/);
  if (filtMatch) {
    const idx = parseInt(filtMatch[1], 10) - 1;
    const v = frame.filtered_channels[idx];
    return v != null && !isNaN(v) ? v : null;
  }

  if (key === "imu_roll") return frame.imu.roll;
  if (key === "imu_pitch") return frame.imu.pitch;
  if (key === "imu_yaw") return frame.imu.yaw;

  const fingerMatch = key.match(/^finger_(\d+)$/);
  if (fingerMatch) {
    const idx = parseInt(fingerMatch[1], 10) - 1;
    const v = frame.derived.finger_angles[idx];
    return v != null && !isNaN(v) ? v : null;
  }

  return null;
}
