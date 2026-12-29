export type TirePosition = 'FL' | 'FR' | 'RL' | 'RR';

export const TIRE_POSITIONS: TirePosition[] = ['FL', 'FR', 'RL', 'RR'];

export const TIRE_LABELS: Record<TirePosition, string> = {
  FL: 'წინა მარცხენა',
  FR: 'წინა მარჯვენა',
  RL: 'უკანა მარცხენა',
  RR: 'უკანა მარჯვენა',
};

export interface TireSensorData {
  macAddress: string;
  name: string;
  rssi: number;
  rawHex: string;
  pressurePsi?: number | null;
  temperatureC?: number | null;
  batteryPct?: number | null;
  alarmActive?: boolean;
  lastUpdated: number;
}

export interface TpmsSettings {
  pairingRssi: number;
  monitoringRssi: number;
  pressureUnit: PressureUnit;
  minPressurePsi: number;
}

export type MetricHealthState = 'ok' | 'alert' | 'neutral';

export interface TireHealthStatus {
  overall: 'ok' | 'alert' | 'no-data';
  isLowPressure: boolean;
  isLowBattery: boolean;
  isSignalLost: boolean;
  pressureState: MetricHealthState;
  batteryState: MetricHealthState;
  signalState: MetricHealthState;
  alertReasons: string[];
}

export interface DecodedTpmsPayload {
  valid: boolean;
  companyId: string;
  sensorIdHex: string;
  pressurePsi: number | null;
  pressureBar: number | null;
  temperatureC: number | null;
  batteryPct: number | null;
  alarmActive: boolean;
  byteCount: number;
  segments: Array<{
    label: string;
    bytes: string;
    value: string;
  }>;
  error?: string;
}

export interface BlePacketLog {
  id: string;
  timestamp: number;
  macAddress: string;
  name: string;
  rssi: number;
  threshold: number;
  passed: boolean;
  rejectReason?: string;
  assignedTo?: TirePosition;
  rawHex: string;
  pressurePsi?: number | null;
  temperatureC?: number | null;
  batteryPct?: number | null;
}

export interface RssiSample {
  id: number;
  timestamp: number;
  rssi: number;
  threshold: number;
  macAddress: string;
  passed: boolean;
}

export type ScanSourceMode = 'simulation' | 'web-bluetooth';
export type PressureUnit = 'PSI' | 'BAR';
export type ActiveTab = 'scanner' | 'packets' | 'settings' | 'android';
