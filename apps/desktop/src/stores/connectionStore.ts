import { create } from "zustand";

export type ConnectionStatus =
  | "idle"
  | "scanning"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "error";

export interface BleDeviceInfo {
  name: string;
  address: string;
  rssi: number | null;
  protocol?: string;
}

export interface SavedBleProfile {
  name: string;
  device_address: string;
  service_uuid: string;
  char_uuid: string;
}

export type ConnectionTabId = "serial" | "ble" | "simulator" | "monitor";
export type SimulatorMode = "Sine" | "Triangle" | "Sawtooth" | "Step" | "Noise";
export type SerialParity = "none" | "odd" | "even";
export type SerialFlowControl = "none" | "hardware" | "software";

export interface SerialConfigState {
  selectedPort: string;
  baudRate: number;
  dataBits: number;
  parity: SerialParity;
  stopBits: number;
  flowControl: SerialFlowControl;
}

export interface SimulatorState {
  running: boolean;
  mode: SimulatorMode;
  channelCount: number;
  sampleRate: number;
  noiseLevel: number;
  imuEnabled: boolean;
  loaded: boolean;
}

interface BleServices {
  uuid: string;
  characteristics: { uuid: string; properties: string[] }[];
}

interface ConnectionState {
  status: ConnectionStatus;
  connectionType: "none" | "serial" | "ble" | "simulator";
  connectionId: string | null;
  portName: string | null;
  errorMessage: string | null;
  reconnectAttempts: number;
  maxReconnectAttempts: number;
  // BLE scan state (persists across page navigation)
  bleDevices: BleDeviceInfo[];
  bleScanning: boolean;
  bleScanStartTime: number; // Date.now() when scan started, 0 = not scanning
  bleStatusMsg: string;
  bleDeviceAddress: string;
  bleServiceUuid: string;
  bleCharUuid: string;
  bleConnected: boolean;
  bleServices: BleServices[];
  bleSavedProfiles: SavedBleProfile[];
  activeConnectionTab: ConnectionTabId;
  serialConfig: SerialConfigState;
  simulator: SimulatorState;

  setStatus: (status: ConnectionStatus) => void;
  setConnected: (type: "serial" | "ble" | "simulator", id: string, port: string) => void;
  setDisconnected: () => void;
  setError: (msg: string) => void;
  setReconnecting: (attempt: number, max: number) => void;
  setActiveConnectionTab: (tab: ConnectionTabId) => void;
  setSerialConfig: (patch: Partial<SerialConfigState>) => void;
  setSimulatorState: (patch: Partial<SimulatorState>) => void;
  // BLE actions
  setBleDevices: (devices: BleDeviceInfo[]) => void;
  addBleDevice: (device: BleDeviceInfo) => void;
  setBleScanning: (v: boolean) => void;
  resetBleScanStuck: () => void;
  setBleStatusMsg: (msg: string) => void;
  setBleDeviceAddress: (addr: string) => void;
  setBleServiceUuid: (uuid: string) => void;
  setBleCharUuid: (uuid: string) => void;
  setBleConnected: (v: boolean) => void;
  setBleServices: (svc: BleServices[]) => void;
  setBleSavedProfiles: (profiles: SavedBleProfile[]) => void;
  clearBleScan: () => void;
}

export const useConnectionStore = create<ConnectionState>((set) => ({
  status: "idle",
  connectionType: "none",
  connectionId: null,
  portName: null,
  errorMessage: null,
  reconnectAttempts: 0,
  maxReconnectAttempts: 5,
  bleDevices: [],
  bleScanning: false,
  bleScanStartTime: 0,
  bleStatusMsg: "",
  bleDeviceAddress: "",
  bleServiceUuid: "",
  bleCharUuid: "",
  bleConnected: false,
  bleServices: [],
  bleSavedProfiles: [],
  activeConnectionTab: "serial",
  serialConfig: {
    selectedPort: "",
    baudRate: 115200,
    dataBits: 8,
    parity: "none",
    stopBits: 1,
    flowControl: "none",
  },
  simulator: {
    running: false,
    mode: "Sine",
    channelCount: 5,
    sampleRate: 50,
    noiseLevel: 0.05,
    imuEnabled: true,
    loaded: false,
  },

  setStatus: (status) => set({ status }),
  setConnected: (type, id, port) =>
    set({
      status: "connected", connectionType: type, connectionId: id,
      portName: port, errorMessage: null, reconnectAttempts: 0,
      simulator: type === "simulator"
        ? { ...useConnectionStore.getState().simulator, running: true, loaded: true }
        : useConnectionStore.getState().simulator,
    }),
  setDisconnected: () =>
    set((state) => ({
      status: "idle", connectionType: "none", connectionId: null,
      portName: null, errorMessage: null, reconnectAttempts: 0,
      bleConnected: false,
      simulator: state.connectionType === "simulator"
        ? { ...state.simulator, running: false, loaded: true }
        : state.simulator,
    })),
  setError: (msg) => set({ status: "error", errorMessage: msg }),
  setReconnecting: (attempt, max) =>
    set({ status: "reconnecting", reconnectAttempts: attempt, maxReconnectAttempts: max }),
  setActiveConnectionTab: (tab) => set({ activeConnectionTab: tab }),
  setSerialConfig: (patch) =>
    set((state) => ({ serialConfig: { ...state.serialConfig, ...patch } })),
  setSimulatorState: (patch) =>
    set((state) => ({ simulator: { ...state.simulator, ...patch } })),
  setBleDevices: (devices) => set({ bleDevices: devices }),
  addBleDevice: (device) => set((s) => ({
    bleDevices: s.bleDevices.some((d) => d.address === device.address)
      ? s.bleDevices : [...s.bleDevices, device],
  })),
  setBleScanning: (v) => set({ bleScanning: v, bleScanStartTime: v ? Date.now() : 0 }),
  resetBleScanStuck: () => {
    const state = useConnectionStore.getState();
    if (state.bleScanning && state.bleScanStartTime > 0 && Date.now() - state.bleScanStartTime > 15000) {
      set({ bleScanning: false, bleScanStartTime: 0, bleStatusMsg: "Scan state recovered (previous scan completed)" });
    }
  },
  setBleStatusMsg: (msg) => set({ bleStatusMsg: msg }),
  setBleDeviceAddress: (addr) => set({ bleDeviceAddress: addr }),
  setBleServiceUuid: (uuid) => set({ bleServiceUuid: uuid }),
  setBleCharUuid: (uuid) => set({ bleCharUuid: uuid }),
  setBleConnected: (v) => set({ bleConnected: v }),
  setBleServices: (svc) => set({ bleServices: svc }),
  setBleSavedProfiles: (profiles) => set({ bleSavedProfiles: profiles }),
  clearBleScan: () => set({ bleDevices: [], bleStatusMsg: "" }),
}));

// Module-level BLE event listeners (survive component mount/unmount)
// This ensures bleScanning is always reset when scan completes, even
// if the BLE tab component is not currently mounted.
import { listen } from "@tauri-apps/api/event";
listen<{ error?: string }>("ble/scan_complete", (event) => {
  const s = useConnectionStore.getState();
  if (s.bleScanning) {
    s.setBleScanning(false);
    if (event.payload.error) {
      s.setBleStatusMsg(`Scan error: ${event.payload.error}`);
    } else {
      s.setBleStatusMsg("Scan complete");
    }
  }
}).catch(() => {});
