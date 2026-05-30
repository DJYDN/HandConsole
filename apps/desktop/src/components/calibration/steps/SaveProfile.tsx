import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useCalibrationStore, type CapturedPose } from "../calibrationStore";

interface Props {
  onSaved: () => void;
}

function buildSensorMinMax(
  rest: CapturedPose | null,
  open: CapturedPose | null,
  fist: CapturedPose | null,
): { sensorMin: number[]; sensorMax: number[] } {
  // Determine min/max from captured poses.
  // Typically: rest ≈ intermediate, open ≈ minimum bend, fist ≈ maximum bend.
  const allPoses = [rest, open, fist].filter(Boolean) as CapturedPose[];
  if (allPoses.length === 0) {
    return {
      sensorMin: [0, 0, 0, 0, 0],
      sensorMax: [1023, 1023, 1023, 1023, 1023],
    };
  }
  const chCount = allPoses[0].channels.length;
  const sensorMin = new Array(chCount).fill(Infinity);
  const sensorMax = new Array(chCount).fill(-Infinity);
  for (const pose of allPoses) {
    for (let i = 0; i < Math.min(chCount, 5); i++) {
      if (pose.channels[i] < sensorMin[i]) sensorMin[i] = pose.channels[i];
      if (pose.channels[i] > sensorMax[i]) sensorMax[i] = pose.channels[i];
    }
  }
  return { sensorMin, sensorMax };
}

export default function SaveProfile({ onSaved }: Props) {
  const store = useCalibrationStore();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    const profileName = name.trim();
    if (!profileName) {
      setError("Please enter a profile name.");
      return;
    }
    setSaving(true);
    setError("");

    const { sensorMin, sensorMax } = buildSensorMinMax(
      store.capturedRest,
      store.capturedOpen,
      store.capturedFist,
    );

    const profile = {
      profile_name: profileName,
      handedness: store.handedness,
      sensor_min: Object.fromEntries(
        sensorMin.map((v, i) => [`ch${i + 1}`, v]),
      ),
      sensor_max: Object.fromEntries(
        sensorMax.map((v, i) => [`ch${i + 1}`, v]),
      ),
      mapping: Object.fromEntries(
        ["thumb", "index", "middle", "ring", "pinky"].map((name, i) => [
          name,
          {
            mcp_max_deg: store.mappingParams.mcpMaxDeg?.[i] ?? 75,
            pip_ratio: store.mappingParams.pipRatio?.[i] ?? 0.72,
            dip_ratio: store.mappingParams.dipRatio?.[i] ?? 0.55,
            invert: false,
            deadzone: 0.02,
            smooth_alpha: 0.25,
          },
        ]),
      ),
      imu_enabled: true,
      imu_zero_roll: store.imuZero.roll,
      imu_zero_pitch: store.imuZero.pitch,
      imu_zero_yaw: store.imuZero.yaw,
    };

    try {
      await invoke("save_calibration_profile", { profileJson: JSON.stringify(profile) });
      await invoke("set_active_calibration", { profileName: profileName });
    } catch (e) {
      console.error("Save failed:", e);
      setError(String(e));
      return;
    } finally {
      setSaving(false);
    }
    // Call onSaved AFTER state cleanup so parent can unmount safely
    onSaved();
  };

  return (
    <div className="cal-step-content">
      <p className="cal-step-desc">
        Give your calibration profile a name and save it. The profile will be
        immediately activated.
      </p>

      <div className="cal-save-form">
        <label className="cal-save-label">
          Profile Name
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. default_right_hand"
            className="cal-save-input"
            autoFocus
          />
        </label>

        {error && <div className="cal-save-error">{error}</div>}

        <button
          className="btn btn-primary"
          onClick={handleSave}
          disabled={saving}
        >
          {saving ? "Saving…" : "Save Profile"}
        </button>
      </div>
    </div>
  );
}
