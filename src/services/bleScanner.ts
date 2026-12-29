/**
 * რეალური BLE TPMS სკანირების სერვისი Capacitor 9 Android პლაგინით (`TpmsBle`).
 * - RSSI ვალიდაცია ბლოკავს მხოლოდ Android-ის შეცდომის კოდს `127` ან შეუძლებელ დიაპაზონს (`> 20 || < -105`).
 * - დადებითი/ნულოვანი ძლიერი სიგნალები (`0 dBm`, `+4 dBm`, `+8 dBm`) სრულად დაშვებულია.
 * - არ ითხოვს აუცილებლად deviceName-ს ან connectable რეჟიმს (მხარს უჭერს Non-Connectable და N/A TPMS სენსორებს).
 * - დაწყვილებისას აგზავნის ყველა ნაპოვნ BLE კანდიდატს Live სიაში, დალაგებულს RSSI-ს კლებით.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { TireSensorData } from '../types/tpms';
import { parseTpmsHex } from '../lib/tpmsProtocol';

/** დაწყვილების RSSI ზღვარი პარამეტრებისთვის (საწყისი -42 dBm) */
export const PAIRING_RSSI_MIN = -70;
export const PAIRING_RSSI_MAX = -20;
export const DEFAULT_PAIRING_RSSI = -42;

/** Android BLE-ში 127 ნიშნავს "RSSI unavailable"; 0..+20 dBm ახლო სიგნალები დაშვებულია */
export const BLE_RSSI_UNAVAILABLE = 127;
export const MAX_VALID_BLE_RSSI = 20;
export const MIN_VALID_BLE_RSSI = -105;

/** შენახული სენსორების მონიტორინგის RSSI დიაპაზონი */
export const MONITORING_RSSI_MIN = -105;
export const MONITORING_RSSI_MAX = -60;
export const MONITORING_RSSI_THRESHOLD = -95;

export interface RawBleSensorPayload {
  macAddress: string;
  name?: string;
  rssi: number | null | undefined;
  rawHex?: string;
  serviceUuids?: string[];
  lastUpdated?: number;
}

/**
 * ამოწმებს, არის თუ არა BLE RSSI მნიშვნელობა ვალიდური:
 * ბლოკავს მხოლოდ `127`-ს, `null/NaN`-ს ან შეუძლებელ დიაპაზონს (`> 20 || < -105`).
 * `0 dBm`, `+4 dBm`, `+8 dBm` სრულად დაშვებულია!
 */
export function isValidBleRssi(rssi: number | null | undefined): rssi is number {
  return (
    typeof rssi === 'number' &&
    Number.isFinite(rssi) &&
    rssi !== BLE_RSSI_UNAVAILABLE &&
    rssi <= MAX_VALID_BLE_RSSI &&
    rssi >= MIN_VALID_BLE_RSSI
  );
}

/**
 * აფორმატებს RSSI მნიშვნელობას მკაფიოდ (დადებითზე `+` ნიშნით, მაგ. `+8 dBm`, `0 dBm`, `-55 dBm`).
 */
export function formatBleRssi(rssi: number | null | undefined): string {
  if (!isValidBleRssi(rssi)) return '—';
  return rssi > 0 ? `+${rssi} dBm` : `${rssi} dBm`;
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
  const decoded = parseTpmsHex(raw.rawHex ?? '');
  return {
    macAddress: raw.macAddress.toUpperCase(),
    name: raw.name?.trim() || 'უცნობი BLE',
    rssi: isValidBleRssi(raw.rssi) ? raw.rssi : -105,
    rawHex: raw.rawHex && raw.rawHex.trim() ? raw.rawHex.trim() : '—',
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
 * იწყებს Live BLE კანდიდატების სკანირებას დიდხანს დაჭერისას:
 * ბლოკავს მხოლოდ `rssi === 127` და არარეალურ მნიშვნელობებს (`> 20 || < -105`),
 * უწყვეტად აწვდის ყველა აღმოჩენილ BLE მოწყობილობას `onCandidateDetected` კოლბექს,
 * სანამ მომხმარებელი არ აირჩევს სენსორს ან არ დახურავს მოდალს.
 */
export async function startLivePairingDiscovery(params: {
  rssiThreshold: number;
  onCandidateDetected: (candidate: TireSensorData) => void;
  onError: (message: string) => void;
}): Promise<BleScanSession | null> {
  const perm = await requestBlePermissionsDirectly();
  if (!perm.granted) {
    params.onError(perm.error || 'საჭიროა Bluetooth ნებართვა');
    return null;
  }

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
      if (stopped) return;
      // ვბლოკავთ მხოლოდ 127-ს და შეუძლებელ დიაპაზონს (> 20 || < -105)
      if (!isValidBleRssi(raw.rssi) || !raw.macAddress) {
        return;
      }
      params.onCandidateDetected(toTireSensorData(raw));
    });

    errorHandle = await TpmsBle.addListener('scanError', (err) => {
      void cleanup();
      params.onError(err.message || 'BLE სკანირების შეცდომა');
    });

    await TpmsBle.startPairingScan({
      rssiThreshold: params.rssiThreshold,
      excludedMacs: [],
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
 * პარამეტრებში მითითებული დიაპაზონით (-95 dBm), 127 dBm-ის დაბლოკვით.
 */
export async function startKnownSensorsMonitoring(params: {
  knownMacs: string[];
  minRssi?: number;
  onSensorUpdate: (sensor: TireSensorData) => void;
}): Promise<BleScanSession | null> {
  if (!Capacitor.isNativePlatform() || params.knownMacs.length === 0) {
    return null;
  }

  const activeMinRssi = params.minRssi ?? MONITORING_RSSI_THRESHOLD;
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
      if (stopped) return;
      if (!isValidBleRssi(raw.rssi) || raw.rssi < activeMinRssi) {
        return;
      }
      params.onSensorUpdate(toTireSensorData(raw));
    });

    await TpmsBle.startMonitoringScan({
      knownMacs: params.knownMacs,
      minRssi: activeMinRssi,
    });

    return { stop };
  } catch {
    await stop();
    return null;
  }
}
