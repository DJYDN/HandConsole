import { useMemo, useRef, useCallback, useEffect } from "react";
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useStreamStore } from "../../stores/streamStore";
import { useLiveDataViewStore } from "../../stores/liveDataViewStore";
import type { SensorFrame } from "../../types/frame";
import { getRelativeTimestampMs } from "../../utils/frameTime";
import "./DataTable.css";

const ROW_HEIGHT = 28;
const VISIBLE_BUFFER = 5;
const STICKY_FRAME_LEFT = 0;
const STICKY_TIME_LEFT = 70;
const FOLLOW_THRESHOLD = 48;

const columnHelper = createColumnHelper<SensorFrame>();

interface DataTableProps {
  columnVisibility: Record<string, boolean>;
}

export default function DataTable({ columnVisibility }: DataTableProps) {
  const frames = useStreamStore((s) => s.frames);
  const chartOriginMs = useStreamStore((s) => s.chartOriginMs);
  const containerRef = useRef<HTMLDivElement>(null);
  const scrollTop = useLiveDataViewStore((s) => s.scrollTop);
  const followLatest = useLiveDataViewStore((s) => s.followLatest);
  const setScrollTop = useLiveDataViewStore((s) => s.setScrollTop);
  const setFollowLatest = useLiveDataViewStore((s) => s.setFollowLatest);

  const columns = useMemo(
    () => [
      columnHelper.accessor("frame_id", {
        header: "Frame",
        size: 70,
        cell: (info) => <span className="cell-id">{info.getValue()}</span>,
      }),
      columnHelper.accessor("timestamp_ms", {
        header: "Time (ms)",
        size: 110,
        cell: (info) => {
          const ms = getRelativeTimestampMs(info.row.original, chartOriginMs);
          const s = Math.floor(ms / 1000);
          const m = Math.floor(s / 60);
          return `${m}:${(s % 60).toString().padStart(2, "0")}.${(ms % 1000).toString().padStart(3, "0")}`;
        },
      }),
      ...Array.from({ length: 5 }, (_, i) =>
        columnHelper.accessor((row) => row.raw_channels[i] ?? Number.NaN, {
          id: `raw_ch${i + 1}`,
          header: `Raw CH${i + 1}`,
          size: 90,
          cell: (info) => {
            const v = info.getValue();
            return (
              <span className={`cell-num ${isNaN(v) ? "cell-nan" : ""}`}>
                {isNaN(v) ? "NaN" : v.toFixed(1)}
              </span>
            );
          },
        })
      ),
      columnHelper.accessor("imu.roll", {
        id: "imu_roll",
        header: "Roll°",
        size: 70,
        cell: (info) => info.getValue().toFixed(1),
      }),
      columnHelper.accessor("imu.pitch", {
        id: "imu_pitch",
        header: "Pitch°",
        size: 70,
        cell: (info) => info.getValue().toFixed(1),
      }),
      columnHelper.accessor("imu.yaw", {
        id: "imu_yaw",
        header: "Yaw°",
        size: 70,
        cell: (info) => info.getValue().toFixed(1),
      }),
      ...Array.from({ length: 5 }, (_, i) =>
        columnHelper.accessor((row) => row.derived.finger_angles[i], {
          id: `finger_${i + 1}`,
          header: `Finger ${i + 1}`,
          size: 80,
          cell: (info) => {
            const v = info.getValue();
            return v != null ? v.toFixed(2) : "--";
          },
        })
      ),
    ],
    [chartOriginMs]
  );

  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: frames,
    columns,
    state: { columnVisibility },
    getCoreRowModel: getCoreRowModel(),
  });

  const visibleColumns = table.getVisibleLeafColumns();
  const containerHeight = containerRef.current?.clientHeight ?? 400;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - VISIBLE_BUFFER);
  const endIdx = Math.min(
    frames.length,
    Math.ceil((scrollTop + containerHeight) / ROW_HEIGHT) + VISIBLE_BUFFER
  );
  const bottomSpacerHeight = Math.max(0, (frames.length - endIdx) * ROW_HEIGHT);

  const visibleRows = useMemo(() => {
    return frames.slice(startIdx, endIdx).map((frame, i) => {
      const row = table.getRowModel().rows.find((r) => r.original === frame);
      return { frame, row, index: startIdx + i };
    });
  }, [frames, startIdx, endIdx, table]);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    const nextScrollTop = e.currentTarget.scrollTop;
    const maxScrollTop = Math.max(0, e.currentTarget.scrollHeight - e.currentTarget.clientHeight);
    setScrollTop(nextScrollTop);
    setFollowLatest(maxScrollTop - nextScrollTop <= FOLLOW_THRESHOLD);
  }, [setFollowLatest, setScrollTop]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (followLatest) {
      container.scrollTop = container.scrollHeight;
      const nextScrollTop = Math.max(0, container.scrollHeight - container.clientHeight);
      if (nextScrollTop !== scrollTop) {
        setScrollTop(nextScrollTop);
      }
      return;
    }
    if (Math.abs(container.scrollTop - scrollTop) > 1) {
      container.scrollTop = scrollTop;
    }
  }, [followLatest, frames.length, scrollTop, setScrollTop]);

  return (
    <div className="data-table-wrapper" ref={containerRef} onScroll={handleScroll}>
      <table className="data-table">
        <thead className="data-table-header">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((header, index) => (
                <th
                  key={header.id}
                  style={{ width: header.getSize(), minWidth: header.getSize() }}
                  className={index === 0 ? "sticky-col sticky-col-frame" : index === 1 ? "sticky-col sticky-col-time" : ""}
                >
                  {flexRender(header.column.columnDef.header, header.getContext())}
                </th>
              ))}
            </tr>
          ))}
        </thead>
        <tbody>
          <tr style={{ height: startIdx * ROW_HEIGHT }} />
          {visibleRows.map(({ frame, row }) =>
            row ? (
              <tr key={frame.frame_id} style={{ height: ROW_HEIGHT }}>
                {row.getVisibleCells().map((cell, index) => (
                  <td
                    key={cell.id}
                    className={index === 0 ? "sticky-col sticky-col-frame" : index === 1 ? "sticky-col sticky-col-time" : ""}
                    style={index === 0 ? { left: STICKY_FRAME_LEFT } : index === 1 ? { left: STICKY_TIME_LEFT } : undefined}
                  >
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ) : (
              <tr key={frame.frame_id} style={{ height: ROW_HEIGHT }}>
                {visibleColumns.map((col, index) => (
                  <td
                    key={col.id}
                    className={index === 0 ? "sticky-col sticky-col-frame" : index === 1 ? "sticky-col sticky-col-time" : ""}
                    style={index === 0 ? { left: STICKY_FRAME_LEFT } : index === 1 ? { left: STICKY_TIME_LEFT } : undefined}
                  >
                    --
                  </td>
                ))}
              </tr>
            )
          )}
          <tr style={{ height: bottomSpacerHeight }} />
        </tbody>
      </table>
    </div>
  );
}
