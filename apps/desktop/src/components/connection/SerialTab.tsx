import { useState, useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { useConnectionStore } from "../../stores/connectionStore";
import "./SerialTab.css";

interface SerialPortInfo {
  name: string;
  description: string;
  vid: number;
  pid: number;
  available: boolean;
  is_bluetooth: boolean;
}

export default function SerialTab() {
  const [ports, setPorts] = useState<SerialPortInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const { status: connStatus, serialConfig, setConnected, setDisconnected, setSerialConfig } = useConnectionStore();
  const connected = connStatus === "connected";

  const scanPorts = async () => {
    setScanning(true);
    try {
      const result = await invoke<SerialPortInfo[]>("list_serial_ports");
      setPorts(result);
      setStatusMsg(`Found ${result.length} port(s)`);
    } catch (e) {
      setStatusMsg(`Scan error: ${e}`);
    }
    setScanning(false);
  };

  const connect = async () => {
    if (!serialConfig.selectedPort) {
      setStatusMsg("Please select a port");
      return;
    }
    try {
      const profile = {
        name: serialConfig.selectedPort,
        port: serialConfig.selectedPort,
        baud_rate: serialConfig.baudRate,
        data_bits: serialConfig.dataBits,
        parity: serialConfig.parity,
        stop_bits: serialConfig.stopBits,
        flow_control: serialConfig.flowControl,
      };
      setStatusMsg("Connecting...");
      await invoke("open_serial_port", { profileJson: JSON.stringify(profile) });
      setConnected("serial", `serial_${serialConfig.selectedPort}`, serialConfig.selectedPort);
      setStatusMsg(`Connected to ${serialConfig.selectedPort}`);
    } catch (e) {
      setStatusMsg(`Connection failed: ${e}`);
      setDisconnected();
    }
  };

  const disconnect = async () => {
    try {
      await invoke("close_serial_port");
      setDisconnected();
      setStatusMsg("Disconnected");
    } catch (e) {
      setStatusMsg(`Disconnect error: ${e}`);
    }
  };

  useEffect(() => {
    let active = true;

    const loadPorts = async () => {
      setScanning(true);
      try {
        const result = await invoke<SerialPortInfo[]>("list_serial_ports");
        if (!active) return;
        setPorts(result);
        setStatusMsg(`Found ${result.length} port(s)`);
      } catch (e) {
        if (!active) return;
        setStatusMsg(`Scan error: ${e}`);
      } finally {
        if (active) {
          setScanning(false);
        }
      }
    };

    void loadPorts();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="serial-tab">
      <div className="port-list-section">
        <div className="section-header">
          <h3>Serial Ports</h3>
          <button className="btn btn-sm" onClick={scanPorts} disabled={scanning}>
            {scanning ? "Scanning..." : "Scan"}
          </button>
        </div>
        <div className="port-list">
          {ports.length === 0 ? (
            <p className="empty-state">No serial ports found</p>
          ) : (
            ports.map((p) => (
              <div
                key={p.name}
                className={`port-item ${serialConfig.selectedPort === p.name ? "selected" : ""} ${p.is_bluetooth ? "port-bluetooth" : ""}`}
                onClick={() => setSerialConfig({ selectedPort: p.name })}
              >
                {p.is_bluetooth && (
                  <span className="port-bt-icon">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="var(--accent)" strokeWidth="2">
                      <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5"/>
                    </svg>
                  </span>
                )}
                <span className="port-name">{p.name}</span>
                <span className="port-desc">{p.description}</span>
                {p.vid > 0 && (
                  <span className="port-vid">
                    VID:{p.vid.toString(16)} PID:{p.pid.toString(16)}
                  </span>
                )}
                {p.is_bluetooth && (
                  <span className="port-bt-tag">BT</span>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      <div className="config-section">
        <h3>Configuration</h3>
        <div className="config-grid">
          <label>
            Baud Rate
            <select value={serialConfig.baudRate} onChange={(e) => setSerialConfig({ baudRate: Number(e.target.value) })}>
              {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            Data Bits
            <select value={serialConfig.dataBits} onChange={(e) => setSerialConfig({ dataBits: Number(e.target.value) })}>
              {[5, 6, 7, 8].map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>
          </label>
          <label>
            Parity
            <select value={serialConfig.parity} onChange={(e) => setSerialConfig({ parity: e.target.value as typeof serialConfig.parity })}>
              <option value="none">None</option>
              <option value="odd">Odd</option>
              <option value="even">Even</option>
            </select>
          </label>
          <label>
            Stop Bits
            <select value={serialConfig.stopBits} onChange={(e) => setSerialConfig({ stopBits: Number(e.target.value) })}>
              <option value={1}>1</option>
              <option value={2}>2</option>
            </select>
          </label>
          <label>
            Flow Control
            <select value={serialConfig.flowControl} onChange={(e) => setSerialConfig({ flowControl: e.target.value as typeof serialConfig.flowControl })}>
              <option value="none">None</option>
              <option value="hardware">Hardware (RTS/CTS)</option>
              <option value="software">Software (XON/XOFF)</option>
            </select>
          </label>
        </div>
        <div className="connection-actions">
          {!connected ? (
            <button className="btn btn-primary" onClick={connect}>
              Connect
            </button>
          ) : (
            <button className="btn btn-danger" onClick={disconnect}>
              Disconnect
            </button>
          )}
        </div>
        {statusMsg && <p className="status-text">{statusMsg}</p>}
      </div>
    </div>
  );
}
