/**
 * რეალური BLE TPMS სკანირების სერვისი Capacitor 9 Android პლაგინით (`TpmsBle`).
 * - არანაირი სიმულაცია ან Web Bluetooth გადამრთველი.
 * - დაწყვილების რეჟიმი: მკაცრი ახლო დიაპაზონი (-45..-40 dBm, საწყისი -42 dBm, ~2-5 სმ).
 * - მონიტორინგის რეჟიმი: შენახული MAC მისამართებისთვის მაქსიმალური დიაპაზონი (-95 dBm).
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { TireSensorData } from '../types/tpms';
import { parseTpmsHex } from '../lib/tpmsProtocol';

/** დაწყვილების მკაცრი RSSI დიაპაზონი (~2-5 სმ, მაქს. ~10 სმ) */
export const PAIRING_RSSI_MIN = -45;
export const PAIRING_RSSI_MAX = -40;
export const DEFAULT_PAIRING_RSSI = -42;

/** შენახული სენსორების კითხვის მაქსიმალური RSSI დიაპაზონი */
export const MONITORING_RSSI_MIN = -100;
export const MONITORING_RSSI_MAX = -70;
export const MONITORING_RSSI_THRESHOLD = -95;

interface RawBleSensorPayload {
  macAddress: string;
  name: string;
  rssi: number;
  rawHex: string;
  lastUpdated?: number;
}

interface TpmsBleNativePlugin {
  requestBlePermissions(): Promise<{ granted: boolean }>;
  startPairingScan(options: {
    rssiThreshold: number;
    excludedMacs: string[];
  }): Promise<void>;
  stopPairingScan(): Promise<void>;
  startMonitoringScan(options: {
    knownMacs: string[];
    minRssi: number;
  }): Promise<void>;
  stopMonitoringScan(): Promise<void>;
  savePreference(options: { key: string; value: string }): Promise<void>;
  getPreference(options: { key: string }): Promise<{ value: string | null }>;
  removePreference(options: { key: string }): Promise<void>;
  openExternalUrl(options: { url: string }): Promise<void>;
  addListener(
    eventName: 'pairingFound',
    listenerFunc: (sensor: RawBleSensorPayload) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'sensorUpdate',
    listenerFunc: (sensor: RawBleSensorPayload) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'scanError',
    listenerFunc: (error: { code?: number; message?: string }) => void
  ): Promise<PluginListenerHandle>;
}

const TpmsBle = registerPlugin<TpmsBleNativePlugin>('TpmsBle');

export async function saveNativePreference(
  key: string,
  value: string
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await TpmsBle.savePreference({ key, value });
  } catch {
    // fallback: localStorage უკვე შენახულია
  }
}

export async function loadNativePreference(
  key: string
): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await TpmsBle.getPreference({ key });
    return typeof res?.value === 'string' ? res.value : null;
  } catch {
    return null;
  }
}

export async function removeNativePreference(key: string): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await TpmsBle.removePreference({ key });
  } catch {
    // იგნორირება
  }
}

export async function openExternalUrl(url: string): Promise<boolean> {
  if (!url.startsWith('https://') && !url.startsWith('http://')) {
    return false;
  }
  if (Capacitor.isNativePlatform()) {
    try {
      await TpmsBle.openExternalUrl({ url });
      return true;
    } catch {
      return false;
    }
  }
  try {
    const link = document.createElement('a');
    link.href = url;
    link.rel = 'noopener noreferrer';
    link.download = '';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  } catch {
    return false;
  }
}

function toTireSensorData(raw: RawBleSensorPayload): TireSensorData {
  const decoded = parseTpmsHex(raw.rawHex);
  return {
    macAddress: raw.macAddress.toUpperCase(),
    name: raw.name || 'TPMS სენსორი',
    rssi: raw.rssi,
    rawHex: raw.rawHex || '—',
    pressurePsi: decoded.pressurePsi,
    temperatureC: decoded.temperatureC,
    batteryPct: decoded.batteryPct,
    alarmActive: decoded.alarmActive,
    lastUpdated: raw.lastUpdated ?? Date.now(),
  };
}

/**
 * მსუბუქი ვიბრაცია დიდხანს დაჭერის (Long Press) დადასტურებისთვის.
 */
export function triggerHapticFeedback(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(35);
    }
  } catch {
    // მოწყობილობა არ უჭერს მხარს ვიბრაციას
  }
}

/**
 * პირდაპირ იძახებს Android-ის სისტემურ BLE ნებართვის ფანჯარას
 * წინასწარი ახსნა-განმარტებითი მოდალების გარეშე.
 */
export async function requestBlePermissionsDirectly(): Promise<{
  granted: boolean;
  error?: string;
}> {
  if (!Capacitor.isNativePlatform()) {
    return {
      granted: false,
      error: 'რეალური BLE სკანირება მუშაობს Android აპლიკაციაში',
    };
  }

  try {
    const res = await TpmsBle.requestBlePermissions();
    if (!res.granted) {
      return {
        granted: false,
        error: 'სკანირებისთვის ჩართეთ Bluetooth ნებართვა',
      };
    }
    return { granted: true };
  } catch {
    return {
      granted: false,
      error: 'Bluetooth ნებართვის მოთხოვნა ვერ მოხერხდა',
    };
  }
}

export interface BleScanSession {
  stop: () => Promise<void>;
}

/**
 * იწყებს მკაცრ ახლო-მანძილის დაწყვილების სკანირებას (-45..-40 dBm).
 * პირველი ვალიდური სიგნალის დაჭერისთანავე ავტომატურად ჩერდება.
 */
export async function startCloseRangePairingScan(params: {
  rssiThreshold: number;
  excludedMacs: string[];
  onSensorPaired: (sensor: TireSensorData) => void;
  onError: (message: string) => void;
}): Promise<BleScanSession | null> {
  const perm = await requestBlePermissionsDirectly();
  if (!perm.granted) {
    params.onError(perm.error || 'საჭიროა Bluetooth ნებართვა');
    return null;
  }

  const clampedThreshold = Math.max(
    PAIRING_RSSI_MIN,
    Math.min(PAIRING_RSSI_MAX, params.rssiThreshold)
  );

  let foundHandle: PluginListenerHandle | null = null;
  let errorHandle: PluginListenerHandle | null = null;
  let stopped = false;

  const cleanup = async () => {
    if (stopped) return;
    stopped = true;
    try {
      await TpmsBle.stopPairingScan();
    } catch {
      // იგნორირება
    }
    try {
      await foundHandle?.remove();
    } catch {
      // იგნორირება
    }
    try {
      await errorHandle?.remove();
    } catch {
      // იგნორირება
    }
  };

  try {
    foundHandle = await TpmsBle.addListener('pairingFound', (raw) => {
      const sensor = toTireSensorData(raw);
      void cleanup();
      params.onSensorPaired(sensor);
    });

    errorHandle = await TpmsBle.addListener('scanError', (err) => {
      void cleanup();
      params.onError(err.message || 'BLE სკანირების შეცდომა');
    });

    await TpmsBle.startPairingScan({
      rssiThreshold: clampedThreshold,
      excludedMacs: params.excludedMacs,
    });

    return { stop: cleanup };
  } catch (err) {
    await cleanup();
    params.onError(
      err instanceof Error && err.message
        ? err.message
        : 'ჩართეთ Bluetooth და სცადეთ ხელახლა'
    );
    return null;
  }
}

/**
 * იწყებს ფონურ/აქტიურ BLE მონიტორინგს მხოლოდ უკვე შენახული MAC მისამართებისთვის
 * მაქსიმალური დიაპაზონით (-95 dBm), რომ წნევა და ტემპერატურა შორიდანაც განახლდეს.
 */
export async function startKnownSensorsMonitoring(params: {
  knownMacs: string[];
  minRssi?: number;
  onSensorUpdate: (sensor: TireSensorData) => void;
}): Promise<BleScanSession | null> {
  if (!Capacitor.isNativePlatform() || params.knownMacs.length === 0) {
    return null;
  }

  let updateHandle: PluginListenerHandle | null = null;
  let stopped = false;

  const stop = async () => {
    if (stopped) return;
    stopped = true;
    try {
      await TpmsBle.stopMonitoringScan();
    } catch {
      // იგნორირება
    }
    try {
      await updateHandle?.remove();
    } catch {
      // იგნორირება
    }
  };

  try {
    updateHandle = await TpmsBle.addListener('sensorUpdate', (raw) => {
      params.onSensorUpdate(toTireSensorData(raw));
    });

    await TpmsBle.startMonitoringScan({
      knownMacs: params.knownMacs,
      minRssi: params.minRssi ?? MONITORING_RSSI_THRESHOLD,
    });

    return { stop };
  } catch {
    await stop();
    return null;
  }
}
