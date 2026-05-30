import { useEffect, useState, useCallback } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useStreamStore } from "../stores/streamStore";
import "./Playback.css";

interface SessionMeta {
  session_id: string;
  name: string;
  start_time: number;
  end_time: number | null;
  frame_count: number;
  source_type: string;
}

export default function Playback() {
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [selectedId, setSelectedId] = useState<string>("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loading, setLoading] = useState(false);
  const setPlaybackMode = useStreamStore((s) => s.setPlaybackMode);

  const loadSessions = useCallback(async () => {
    const raw: string = await invoke("list_sessions");
    return JSON.parse(raw) as SessionMeta[];
  }, []);

  useEffect(() => {
    let active = true;

    void loadSessions()
      .then((list) => {
        if (!active) return;
        setSessions(list);
        if (list.length > 0 && !selectedId) {
          setSelectedId(list[0].session_id);
        }
      })
      .catch(() => {
        // Backend not available
      });

    return () => {
      active = false;
    };
  }, [loadSessions, selectedId]);

  useEffect(() => {
    let unlistenStatus: (() => void) | undefined;

    const setup = async () => {
      const { listen } = await import("@tauri-apps/api/event");
      unlistenStatus = await listen<{ status: string }>("playback/status", (event) => {
        if (event.payload.status === "stopped") {
          setPlaying(false);
          setPlaybackMode(false);
        }
      });
    };
    setup();

    return () => {
      unlistenStatus?.();
    };
  }, [setPlaybackMode]);

  const handlePlayPause = async () => {
    if (playing) {
      await invoke("stop_playback");
      return;
    }

    if (!selectedId) return;
    setLoading(true);
    try {
      await invoke("start_playback", {
        sessionId: selectedId,
        speed: speed,
      });
      setPlaying(true);
      setPlaybackMode(true);
    } catch (e) {
      console.error("Playback failed:", e);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await invoke("delete_session", { sessionId: id });
      setSessions((prev) => prev.filter((s) => s.session_id !== id));
      if (selectedId === id) setSelectedId("");
    } catch (e) {
      console.error("Delete failed:", e);
    }
  };

  const formatDate = (secs: number): string => {
    const d = new Date(secs * 1000);
    return d.toLocaleString();
  };

  const formatDuration = (start: number, end: number | null): string => {
    if (!end) return "—";
    const s = end - start;
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  return (
    <div className="page playback-page">
      <div className="playback-header">
        <h2>Playback</h2>
        <div className="playback-controls">
          <button
            className={`btn btn-sm ${playing ? "btn-danger" : "btn-primary"}`}
            onClick={handlePlayPause}
            disabled={loading || !selectedId}
          >
            {loading ? "Loading..." : playing ? "Stop" : "Play"}
          </button>

          <label className="playback-speed">
            Speed:
            <select
              value={speed}
              onChange={(e) => setSpeed(Number(e.target.value))}
              disabled={playing}
            >
              <option value={0.5}>0.5x</option>
              <option value={1}>1x</option>
              <option value={2}>2x</option>
              <option value={4}>4x</option>
            </select>
          </label>
        </div>
      </div>

      <div className="playback-sessions">
        {sessions.length === 0 ? (
          <div className="playback-empty">
            <p>No recorded sessions yet.</p>
            <p>Start a recording from the Dashboard or Live Data page.</p>
          </div>
        ) : (
          sessions.map((s) => (
            <div
              key={s.session_id}
              className={`playback-session ${
                selectedId === s.session_id ? "selected" : ""
              }`}
              onClick={() => setSelectedId(s.session_id)}
            >
              <div className="playback-session-info">
                <span className="playback-session-name">
                  {s.name.replace(/^\d+_/, "")}
                </span>
                <span className="playback-session-meta">
                  {formatDate(s.start_time)} | {s.frame_count} frames |{" "}
                  {formatDuration(s.start_time, s.end_time)} | {s.source_type}
                </span>
              </div>
              <button
                className="btn btn-sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDelete(s.session_id);
                }}
              >
                Delete
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
