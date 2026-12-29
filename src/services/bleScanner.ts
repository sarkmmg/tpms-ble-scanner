/**
 * რეალური BLE TPMS სკანირების სერვისი Capacitor 9 Android პლაგინით (`TpmsBle`).
 * - მკაცრი RSSI ვალიდაცია: ბლოკავს 127 dBm (RSSI unavailable), 0-ს, დადებით რიცხვებს
 *   და ზღვარზე სუსტ სიგნალებს (`rssi <= -15 && rssi >= threshold`).
 * - დაწყვილების რეჟიმი: მკაცრი ახლო დიაპაზონი (-45..-40 dBm, საწყისი -42 dBm, ~2-5 სმ)
 *   + TPMS მოწყობილობის ფილტრი (Manufacturer Data, Service UUID 0xFBB0/0x180F/0x181A ან TPMS სახელი).
 * - მონიტორინგის რეჟიმი: შენახული MAC მისამართებისთვის (-95 dBm) 127 dBm-ის დაბლოკვით.
 */

import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { TireSensorData } from '../types/tpms';
import { parseTpmsHex } from '../lib/tpmsProtocol';

/** დაწყვილების მკაცრი RSSI დიაპაზონი (~2-5 სმ, მაქს. ~10 სმ) */
export const PAIRING_RSSI_MIN = -45;
export const PAIRING_RSSI_MAX = -40;
export const DEFAULT_PAIRING_RSSI = -42;

/** Android BLE-ში 127 ნიშნავს "RSSI უცნობია"; -15 dBm-ზე მაღალი სიგნალები არავალიდურია */
export const MAX_VALID_BLE_RSSI = -15;
export const BLE_RSSI_UNAVAILABLE = 127;

/** შენახული სენსორების კითხვის მაქსიმალური RSSI დიაპაზონი */
export const MONITORING_RSSI_MIN = -100;
export const MONITORING_RSSI_MAX = -70;
export const MONITORING_RSSI_THRESHOLD = -95;

const TPMS_SERVICE_UUID_SET = new Set(['FBB0', '180F', '181A']);
const CONSUMER_COMPANY_PREFIXES = ['0x004C:', '0x0006:', '0x0075:', '0x00E0:'];
const TPMS_NAME_REGEX =
  /(tpms|tire|sensor|ble-tpms)|(?:^|[^a-z0-9])(br|tj)(?:[0-9_\-]|$)/i;

export interface RawBleSensorPayload {
  macAddress: string;
  name?: string;
  rssi: number | null | undefined;
  rawHex?: string;
  serviceUuids?: string[];
  lastUpdated?: number;
}

/**
 * ამოწმებს, არის თუ არა BLE RSSI მნიშვნელობა რეალური (არა null, არა 127, არა 0/დადებითი).
 */
export function isValidBleRssi(rssi: number | null | undefined): rssi is number {
  return (
    typeof rssi === 'number' &&
    Number.isFinite(rssi) &&
    rssi !== BLE_RSSI_UNAVAILABLE &&
    rssi <= MAX_VALID_BLE_RSSI &&
    rssi >= -120
  );
}

/**
 * მკაცრი ვალიდაცია დაწყვილების (Pairing) რეჟიმისთვის:
 * მიიღება მხოლოდ `rssi !== null && rssi <= -15 && rssi >= pairingRssiThreshold` (-45..-40 dBm).
 */
export function isValidPairingRssi(
  rssi: number | null | undefined,
  pairingRssiThreshold: number
): boolean {
  const clampedThreshold = Math.max(
    PAIRING_RSSI_MIN,
    Math.min(PAIRING_RSSI_MAX, pairingRssiThreshold)
  );
  return isValidBleRssi(rssi) && rssi >= clampedThreshold;
}

/**
 * ვალიდაცია მონიტორინგის რეჟიმისთვის (ბლოკავს 127/0/დადებით RSSI-ს).
 */
export function isValidMonitoringRssi(
  rssi: number | null | undefined,
  minRssi: number
): boolean {
  return isValidBleRssi(rssi) && rssi >= minRssi;
}

/**
 * TPMS მოწყობილობის ფილტრი TypeScript მხარეს (მეორე დაცვის შრე Java ფილტრთან ერთად):
 * ატარებს მხოლოდ Manufacturer Specific Data-ს (სამომხმარებლო გაჯეტების გარეშე),
 * Service UUID 0xFBB0 / 0x180F / 0x181A-ს ან TPMS / Tire / Sensor / BLE-TPMS / BR / TJ სახელებს.
 */
export function isTpmsDeviceCandidate(raw: RawBleSensorPayload): boolean {
  const rawHex = (raw.rawHex ?? '').trim();
  const hasManufacturerData =
    rawHex.length > 0 &&
    rawHex !== '—' &&
    !CONSUMER_COMPANY_PREFIXES.some((prefix) =>
      rawHex.toUpperCase().startsWith(prefix.toUpperCase())
    );

  const hasTpmsServiceUuid = Array.isArray(raw.serviceUuids)
    ? raw.serviceUuids.some((uuid) =>
        TPMS_SERVICE_UUID_SET.has(uuid.trim().toUpperCase().replace(/^0X/, ''))
      )
    : false;

  const deviceName = (raw.name ?? '').trim();
  const hasTpmsName = deviceName.length > 0 && TPMS_NAME_REGEX.test(deviceName);

  return hasManufacturerData || hasTpmsServiceUuid || hasTpmsName;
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
    name: raw.name?.trim() || 'TPMS სენსორი',
    rssi: isValidBleRssi(raw.rssi) ? raw.rssi : -100,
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
 * ბლოკავს 127 dBm-ს, 0-ს, დადებით მნიშვნელობებს, სუსტ სიგნალებს და არა-TPMS მოწყობილობებს.
 * სანამ ვალიდური TPMS პაკეტი არ გამოჩნდება მითითებულ ზღვარში, არაფერს ინახავს და აგრძელებს ძიებას.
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
      if (stopped) return;

      // მკაცრი TypeScript ვალიდაცია: 127 / 0 / > -15 / < threshold ან არა-TPMS პაკეტი იბლოკება
      if (
        !isValidPairingRssi(raw.rssi, clampedThreshold) ||
        !isTpmsDeviceCandidate(raw)
      ) {
        return;
      }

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
 * პარამეტრებში მითითებული დიაპაზონით (-95 dBm), 127 dBm-ისა და არავალიდური RSSI-ს დაბლოკვით.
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
      if (!isValidMonitoringRssi(raw.rssi, activeMinRssi)) {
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
