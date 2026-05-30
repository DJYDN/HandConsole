import { useEffect, useCallback, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useConnectionStore } from "../../stores/connectionStore";
import type { BleDeviceInfo, SavedBleProfile } from "../../stores/connectionStore";
import "./BleTab.css";

export default function BleTab() {
  const bleScanning = useConnectionStore((s) => s.bleScanning);
  const bleDevices = useConnectionStore((s) => s.bleDevices);
  const bleStatusMsg = useConnectionStore((s) => s.bleStatusMsg);
  const bleDeviceAddress = useConnectionStore((s) => s.bleDeviceAddress);
  const bleServiceUuid = useConnectionStore((s) => s.bleServiceUuid);
  const bleCharUuid = useConnectionStore((s) => s.bleCharUuid);
  const bleConnected = useConnectionStore((s) => s.bleConnected);
  const bleServices = useConnectionStore((s) => s.bleServices);
  const bleSavedProfiles = useConnectionStore((s) => s.bleSavedProfiles);
  const resetBleScanStuck = useConnectionStore((s) => s.resetBleScanStuck);
  const addBleDevice = useConnectionStore((s) => s.addBleDevice);
  const setBleScanning = useConnectionStore((s) => s.setBleScanning);
  const setBleStatusMsg = useConnectionStore((s) => s.setBleStatusMsg);
  const setBleDeviceAddress = useConnectionStore((s) => s.setBleDeviceAddress);
  const setBleServiceUuid = useConnectionStore((s) => s.setBleServiceUuid);
  const setBleCharUuid = useConnectionStore((s) => s.setBleCharUuid);
  const setBleConnected = useConnectionStore((s) => s.setBleConnected);
  const setBleServices = useConnectionStore((s) => s.setBleServices);
  const setBleSavedProfiles = useConnectionStore((s) => s.setBleSavedProfiles);
  const clearBleScan = useConnectionStore((s) => s.clearBleScan);
  const seenAddr = useRef(new Set<string>());
  const scanningRef = useRef(false);

  // Sync scanningRef with store for use in event handlers
  useEffect(() => { scanningRef.current = bleScanning; }, [bleScanning]);

  // Recover stuck scanning state if component re-mounts after scan completed
  useEffect(() => { resetBleScanStuck(); }, [resetBleScanStuck]);

  // Listen for real-time scan events
  useEffect(() => {
    const unsubFound = listen<BleDeviceInfo>("ble/device_found", (event) => {
      const d = event.payload;
      if (!seenAddr.current.has(d.address)) {
        seenAddr.current.add(d.address);
        addBleDevice(d);
      }
    });

    const unsubComplete = listen<{ error?: string }>("ble/scan_complete", (event) => {
      setBleScanning(false);
      if (event.payload.error) {
        setBleStatusMsg(`Scan error: ${event.payload.error}`);
      } else {
        setBleStatusMsg(`Found ${seenAddr.current.size} device(s).`);
      }
    });

    const timeout = setTimeout(() => {
      if (scanningRef.current) {
        setBleScanning(false);
        setBleStatusMsg("Scan timed out.");
      }
    }, 60000);

    return () => {
      clearTimeout(timeout);
      unsubFound.then((f) => f());
      unsubComplete.then((f) => f());
    };
  }, [addBleDevice, setBleScanning, setBleStatusMsg]);

  // Load saved BLE profiles on mount
  useEffect(() => {
    invoke<string>("get_connection_profiles")
      .then((raw) => {
        const data = JSON.parse(raw);
        setBleSavedProfiles(data.ble ?? []);
      })
      .catch(() => {});
  }, [setBleSavedProfiles]);

  const startScan = useCallback(async () => {
    clearBleScan();
    seenAddr.current.clear();
    setBleScanning(true);
    setBleStatusMsg("Scanning...");
    try {
      await invoke("scan_ble");
    } catch (e) {
      setBleStatusMsg(`Scan failed: ${e}`);
      setBleScanning(false);
    }
  }, [clearBleScan, setBleScanning, setBleStatusMsg]);

  const connectTo = async (addr: string, svcUuid?: string, chUuid?: string) => {
    const profile: SavedBleProfile = {
      name: bleDevices.find((d) => d.address === addr)?.name ?? addr,
      device_address: addr,
      service_uuid: svcUuid ?? bleServiceUuid,
      char_uuid: chUuid ?? bleCharUuid,
    };
    try {
      await invoke("connect_ble", { profileJson: JSON.stringify(profile) });
      setBleConnected(true);
      setBleStatusMsg(`Connected to ${profile.name}`);
      await invoke("save_ble_profile", { profileJson: JSON.stringify(profile) });
      const filtered = bleSavedProfiles.filter((p) => p.device_address !== addr);
      setBleSavedProfiles([...filtered, profile]);
      const raw: string = await invoke("ble_discover_services");
      setBleServices(JSON.parse(raw));
    } catch (e) {
      setBleStatusMsg(`Connect failed: ${e}`);
    }
  };

  const handleConnect = async () => {
    const addr = bleDeviceAddress || (bleDevices[0]?.address ?? "");
    if (!addr) {
      setBleStatusMsg("No device selected. Scan first.");
      return;
    }
    await connectTo(addr);
  };

  const handleDisconnect = async () => {
    try {
      await invoke("disconnect_ble");
      setBleConnected(false);
      setBleServices([]);
      setBleStatusMsg("Disconnected.");
    } catch (e) {
      setBleStatusMsg(`Disconnect failed: ${e}`);
    }
  };

  const handleSubscribe = async (uuid: string) => {
    try {
      await invoke("ble_subscribe", { charUuid: uuid });
      setBleCharUuid(uuid);
      setBleStatusMsg(`Subscribed to ${uuid}`);
    } catch (e) {
      setBleStatusMsg(`Subscribe failed: ${e}`);
    }
  };

  const rssiBars = (rssi: number) => {
    const bars = rssi >= -50 ? 5 : rssi >= -65 ? 4 : rssi >= -75 ? 3 : rssi >= -85 ? 2 : rssi >= -95 ? 1 : 0;
    const heights = [6, 9, 12, 15, 18];
    return (
      <span className="ble-rssi-bars">
        {heights.map((h, i) => (
          <span key={i} className={`ble-rssi-bar ${i < bars ? "active" : "inactive"}`} style={{ height: h }} />
        ))}
      </span>
    );
  };

  const statusClass = bleStatusMsg.startsWith("Connected") || bleStatusMsg.startsWith("Found")
    ? "status-success"
    : bleStatusMsg.startsWith("Scan") || bleStatusMsg.startsWith("No") || bleStatusMsg.includes("failed")
      ? "status-error" : "";

  return (
    <div className="ble-tab">
      {/* Saved Profiles */}
      {bleSavedProfiles.length > 0 && (
        <div className="ble-section">
          <div className="ble-section-header">
            <h4>Saved Connections</h4>
            <span className="ble-count">{bleSavedProfiles.length}</span>
          </div>
          <div className="ble-device-list">
            {bleSavedProfiles.map((p) => (
              <div
                key={p.device_address}
                className={`ble-device-item ${bleDeviceAddress === p.device_address ? "selected" : ""}`}
                onClick={() => {
                  setBleDeviceAddress(p.device_address);
                  setBleServiceUuid(p.service_uuid);
                  setBleCharUuid(p.char_uuid);
                }}
              >
                <span className="ble-radio" />
                <span className="ble-device-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="M6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5" />
                  </svg>
                </span>
                <span className="ble-device-info">
                  <span className="ble-device-name">{p.name}</span>
                  <span className="ble-device-addr">{p.device_address}</span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Scan Section */}
      <div className="ble-section">
        <div className="ble-section-header">
          <h4>Scan</h4>
        </div>
        <div className="ble-scan-row">
          <button
            className={`btn btn-primary btn-scan ${bleScanning ? "scanning" : ""}`}
            onClick={startScan}
            disabled={bleScanning}
          >
            {bleScanning && <span className="scan-spinner" />}
            {bleScanning ? "Scanning..." : "Scan BLE Devices"}
          </button>
          {bleScanning && (
            <span className="ble-scan-count">{bleDevices.length} found</span>
          )}
        </div>
      </div>

      {/* Device List */}
      {bleDevices.length > 0 && (
        <div className="ble-section">
          <div className="ble-section-header">
            <h4>Devices</h4>
            <span className="ble-count">{bleDevices.length}</span>
          </div>
          <div className="ble-device-list">
            {bleDevices.map((d) => (
              <div
                key={d.address}
                className={`ble-device-item ${bleDeviceAddress === d.address ? "selected" : ""}`}
                onClick={() => setBleDeviceAddress(d.address)}
              >
                <span className="ble-radio" />
                <span className="ble-device-icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <rect x="2" y="2" width="20" height="20" rx="4" />
                    <line x1="12" y1="8" x2="12" y2="16" />
                    <circle cx="12" cy="18" r="1" />
                  </svg>
                </span>
                <span className="ble-device-info">
                  <span className="ble-device-name">
                    {d.name || "Unknown Device"}
                    {d.protocol && (
                      <span className={`ble-proto-tag ${d.protocol === "Classic" ? "classic" : ""}`}>
                        {d.protocol === "Classic" ? "CLASSIC" : "BLE"}
                      </span>
                    )}
                  </span>
                  <span className="ble-device-addr">{d.address}</span>
                </span>
                {d.protocol !== "Classic" && d.rssi != null && (
                  <>
                    {rssiBars(d.rssi)}
                    <span style={{ fontSize: 11, color: "var(--text-secondary)", minWidth: 40, textAlign: "right" }}>
                      {d.rssi} dBm
                    </span>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Configuration */}
      {bleDeviceAddress && !bleConnected && (
        <div className="ble-section">
          <div className="ble-section-header"><h4>Configuration</h4></div>
          <label>
            Service UUID
            <input type="text" value={bleServiceUuid}
              onChange={(e) => setBleServiceUuid(e.target.value)}
              placeholder="0000ffe0-0000-1000-8000-00805f9b34fb" />
          </label>
          <label>
            Characteristic UUID
            <input type="text" value={bleCharUuid}
              onChange={(e) => setBleCharUuid(e.target.value)}
              placeholder="0000ffe1-0000-1000-8000-00805f9b34fb" />
          </label>
        </div>
      )}

      {/* Connect / Disconnect */}
      {bleDeviceAddress && (
        <div className="connection-actions">
          {!bleConnected ? (
            <button className="btn btn-primary" onClick={handleConnect}>Connect</button>
          ) : (
            <button className="btn btn-danger" onClick={handleDisconnect}>Disconnect</button>
          )}
        </div>
      )}

      {/* Services */}
      {bleServices.length > 0 && (
        <div className="ble-section">
          <div className="ble-section-header"><h4>Services</h4></div>
          {bleServices.map((svc) => (
            <div key={svc.uuid} className="ble-service">
              <div className="ble-service-uuid">Service: {svc.uuid}</div>
              {svc.characteristics.map((ch) => (
                <div key={ch.uuid} className="ble-characteristic">
                  <span className="ble-char-uuid">{ch.uuid}</span>
                  <span className="ble-char-props">[{ch.properties.join(", ")}]</span>
                  <button className="btn btn-sm" onClick={() => handleSubscribe(ch.uuid)}
                    disabled={!ch.properties.includes("NOTIFY") && !ch.properties.includes("INDICATE")}>
                    Subscribe
                  </button>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* Status */}
      {bleStatusMsg && (
        <div className={`connection-status-msg ${statusClass}`}>{bleStatusMsg}</div>
      )}
    </div>
  );
}
