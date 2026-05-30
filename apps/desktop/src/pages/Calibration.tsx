import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import CalibrationWizard from "../components/calibration/CalibrationWizard";
import { useCalibrationStore } from "../components/calibration/calibrationStore";
import type { HandViewHandle } from "../components/hand3d/HandView";
import "../components/calibration/Calibration.css";

interface CalProfileMeta {
  profile_name: string;
  handedness: string;
}

export default function Calibration() {
  const reset = useCalibrationStore((s) => s.reset);
  const [profiles, setProfiles] = useState<CalProfileMeta[]>([]);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [activeProfile, setActiveProfile] = useState<string | null>(null);
  const handRef = useRef<HandViewHandle | null>(null);

  const loadProfiles = async () => {
    const raw: string = await invoke("get_calibration_profiles");
    const data = JSON.parse(raw);
    return {
      list: (data.profiles ?? []) as CalProfileMeta[],
      active: (data.active_profile ?? null) as string | null,
    };
  };

  useEffect(() => {
    let active = true;

    void loadProfiles()
      .then(({ list, active: activeName }) => {
        if (!active) return;
        setProfiles(list);
        setActiveProfile(activeName);
      })
      .catch(() => {
        // Backend not available or no profiles yet
      });

    return () => {
      active = false;
    };
  }, []);

  const handleNewWizard = () => {
    reset();
    setWizardOpen(true);
  };

  const handleSaved = () => {
    setWizardOpen(false);
    void loadProfiles()
      .then(({ list, active }) => {
        setProfiles(list);
        setActiveProfile(active);
      })
      .catch(() => {});
  };

  const handleLoad = async (name: string) => {
    try {
      await invoke("set_active_calibration", { profileName: name });
      setActiveProfile(name);
    } catch (e) {
      console.error("Failed to load calibration profile:", e);
    }
  };

  const handleDelete = async (name: string) => {
    if (!confirm(`Delete calibration profile "${name}"?`)) return;
    try {
      await invoke("delete_calibration_profile", { profileName: name });
      if (activeProfile === name) setActiveProfile(null);
      const { list, active } = await loadProfiles();
      setProfiles(list);
      setActiveProfile(active);
    } catch (e) {
      console.error("Failed to delete calibration profile:", e);
    }
  };

  if (wizardOpen) {
    return (
      <div className="page cal-page">
        <CalibrationWizard
          handRef={handRef}
          onClose={() => setWizardOpen(false)}
          onSaved={handleSaved}
        />
      </div>
    );
  }

  return (
    <div className="page cal-page">
      <div className="cal-header">
        <h2>Calibration</h2>
        <button className="btn btn-primary" onClick={handleNewWizard}>
          + New Calibration
        </button>
      </div>

      {profiles.length === 0 ? (
        <div className="cal-empty">
          <p>No calibration profiles yet.</p>
          <p>Create one to map sensor values to finger joint angles.</p>
        </div>
      ) : (
        <div className="cal-profiles">
          {profiles.map((p) => (
            <div key={p.profile_name} className="cal-profile-card">
              <div className="cal-profile-info">
                <span className="cal-profile-name">{p.profile_name}</span>
                <span className="cal-profile-meta">
                  {p.handedness === "right" ? "Right" : "Left"} hand
                  {p.profile_name === activeProfile && (
                    <span style={{ color: "var(--success)", marginLeft: 8 }}>
                      (active)
                    </span>
                  )}
                </span>
              </div>
              <div className="cal-profile-actions">
                <button
                  className="btn btn-sm"
                  onClick={() => handleLoad(p.profile_name)}
                >
                  Load
                </button>
                <button
                  className="btn btn-sm btn-danger"
                  onClick={() => handleDelete(p.profile_name)}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
