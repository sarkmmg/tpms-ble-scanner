/**
 * TPMS სენსორებისა და პარამეტრების მუდმივი შენახვა (localStorage + Android SharedPreferences)
 * და ფერადი სტატუსების შეფასების ერთიანი ლოგიკა.
 */

import {
  TIRE_POSITIONS,
  type TireHealthStatus,
  type TirePosition,
  type TireSensorData,
  type TpmsSettings,
} from '../types/tpms';
import {
  DEFAULT_PAIRING_RSSI,
  MONITORING_RSSI_MAX,
  MONITORING_RSSI_MIN,
  MONITORING_RSSI_THRESHOLD,
  PAIRING_RSSI_MAX,
  PAIRING_RSSI_MIN,
  loadNativePreference,
  removeNativePreference,
  saveNativePreference,
} from '../services/bleScanner';

const TIRES_STORAGE_KEY = 'tpms_prefs';
const SETTINGS_STORAGE_KEY = 'tpms_settings_v1';

export const LOW_BATTERY_THRESHOLD_PCT = 20;
export const MIN_PRESSURE_LIMIT_MIN_PSI = 18;
export const MIN_PRESSURE_LIMIT_MAX_PSI = 45;

export const DEFAULT_TPMS_SETTINGS: TpmsSettings = {
  pairingRssi: DEFAULT_PAIRING_RSSI,
  monitoringRssi: MONITORING_RSSI_THRESHOLD,
  pressureUnit: 'PSI',
  minPressurePsi: 28,
};

export type StoredTireMap = Partial<Record<TirePosition, TireSensorData>>;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function parseTiresJson(raw: string | null): StoredTireMap {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const result: StoredTireMap = {};
    for (const pos of TIRE_POSITIONS) {
      const entry = parsed[pos] as Partial<TireSensorData> | undefined;
      if (entry && typeof entry.macAddress === 'string') {
        result[pos] = {
          macAddress: entry.macAddress,
          name: typeof entry.name === 'string' ? entry.name : 'TPMS სენსორი',
          rssi: typeof entry.rssi === 'number' ? entry.rssi : -100,
          rawHex: typeof entry.rawHex === 'string' ? entry.rawHex : '—',
          pressurePsi:
            typeof entry.pressurePsi === 'number' ? entry.pressurePsi : null,
          temperatureC:
            typeof entry.temperatureC === 'number' ? entry.temperatureC : null,
          batteryPct:
            typeof entry.batteryPct === 'number' ? entry.batteryPct : null,
          alarmActive: Boolean(entry.alarmActive),
          lastUpdated:
            typeof entry.lastUpdated === 'number' ? entry.lastUpdated : 0,
        };
      }
    }
    return result;
  } catch {
    return {};
  }
}

function sanitizeSettings(
  input: Partial<TpmsSettings> | null | undefined
): TpmsSettings {
  const pairingRssi =
    typeof input?.pairingRssi === 'number' && !Number.isNaN(input.pairingRssi)
      ? Math.round(clamp(input.pairingRssi, PAIRING_RSSI_MIN, PAIRING_RSSI_MAX))
      : DEFAULT_TPMS_SETTINGS.pairingRssi;

  const monitoringRssi =
    typeof input?.monitoringRssi === 'number' &&
    !Number.isNaN(input.monitoringRssi)
      ? Math.round(
          clamp(input.monitoringRssi, MONITORING_RSSI_MIN, MONITORING_RSSI_MAX)
        )
      : DEFAULT_TPMS_SETTINGS.monitoringRssi;

  const pressureUnit = input?.pressureUnit === 'BAR' ? 'BAR' : 'PSI';

  const minPressurePsi =
    typeof input?.minPressurePsi === 'number' &&
    !Number.isNaN(input.minPressurePsi)
      ? Number(
          clamp(
            input.minPressurePsi,
            MIN_PRESSURE_LIMIT_MIN_PSI,
            MIN_PRESSURE_LIMIT_MAX_PSI
          ).toFixed(1)
        )
      : DEFAULT_TPMS_SETTINGS.minPressurePsi;

  return {
    pairingRssi,
    monitoringRssi,
    pressureUnit,
    minPressurePsi,
  };
}

function parseSettingsJson(raw: string | null): TpmsSettings {
  if (!raw) return { ...DEFAULT_TPMS_SETTINGS };
  try {
    const parsed = JSON.parse(raw) as Partial<TpmsSettings>;
    return sanitizeSettings(parsed);
  } catch {
    return { ...DEFAULT_TPMS_SETTINGS };
  }
}

/**
 * აფასებს საბურავის სენსორის სტატუსს წითელი/მწვანე/ნეიტრალური ფერებისთვის:
 * - წითელი (#F85149): დაბალი წნევა, დამჯდარი ელემენტი (<20%), ან ხარვეზი / დაკარგული სიგნალი.
 * - მწვანე (#3FB950): წნევა ნორმაშია, ელემენტი კარგადაა და კავშირი გამართულია.
 */
export function evaluateTireHealth(
  data: TireSensorData,
  settings: TpmsSettings
): TireHealthStatus {
  const isLowPressure =
    data.pressurePsi != null && data.pressurePsi < settings.minPressurePsi;
  const isLowBattery =
    data.batteryPct != null && data.batteryPct < LOW_BATTERY_THRESHOLD_PCT;
  const isSignalLost =
    Boolean(data.alarmActive) ||
    data.rssi <= -100 ||
    data.rssi < settings.monitoringRssi;

  const alertReasons: string[] = [];
  if (isLowPressure) alertReasons.push('დაბალი წნევა');
  if (isLowBattery) alertReasons.push('ელემენტი დამჯდარია');
  if (isSignalLost) {
    alertReasons.push(
      data.alarmActive ? 'სენსორის გაფრთხილება' : 'სიგნალი დაკარგულია'
    );
  }

  return {
    overall: alertReasons.length > 0 ? 'alert' : 'ok',
    isLowPressure,
    isLowBattery,
    isSignalLost,
    pressureState:
      data.pressurePsi == null ? 'neutral' : isLowPressure ? 'alert' : 'ok',
    batteryState:
      data.batteryPct == null ? 'neutral' : isLowBattery ? 'alert' : 'ok',
    signalState: isSignalLost ? 'alert' : 'ok',
    alertReasons,
  };
}

export const tpmsStorage = {
  loadAllTires(): StoredTireMap {
    try {
      return parseTiresJson(window.localStorage.getItem(TIRES_STORAGE_KEY));
    } catch {
      return {};
    }
  },

  saveAllTires(tires: StoredTireMap): void {
    const serialized = JSON.stringify(tires);
    try {
      window.localStorage.setItem(TIRES_STORAGE_KEY, serialized);
    } catch {
      // იგნორირება
    }
    void saveNativePreference(TIRES_STORAGE_KEY, serialized);
  },

  saveTire(position: TirePosition, data: TireSensorData): void {
    const current = this.loadAllTires();
    current[position] = data;
    this.saveAllTires(current);
  },

  removeTire(position: TirePosition): void {
    const current = this.loadAllTires();
    delete current[position];
    this.saveAllTires(current);
  },

  clearAll(): void {
    try {
      window.localStorage.removeItem(TIRES_STORAGE_KEY);
    } catch {
      // იგნორირება
    }
    void removeNativePreference(TIRES_STORAGE_KEY);
  },

  loadSettings(): TpmsSettings {
    try {
      return parseSettingsJson(
        window.localStorage.getItem(SETTINGS_STORAGE_KEY)
      );
    } catch {
      return { ...DEFAULT_TPMS_SETTINGS };
    }
  },

  saveSettings(settings: TpmsSettings): TpmsSettings {
    const clean = sanitizeSettings(settings);
    const serialized = JSON.stringify(clean);
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, serialized);
    } catch {
      // იგნორირება
    }
    void saveNativePreference(SETTINGS_STORAGE_KEY, serialized);
    return clean;
  },

  /**
   * Android აპლიკაციის გახსნისას ასინქრონულად ამოწმებს native SharedPreferences-ს:
   * თუ localStorage გასუფთავებულია, ავტომატურად აღადგენს შენახულ საბურავებსა და პარამეტრებს.
   */
  async hydrateFromNative(): Promise<{
    tires: StoredTireMap;
    settings: TpmsSettings;
    restored: boolean;
  }> {
    const localTires = this.loadAllTires();
    const localSettingsRaw = (() => {
      try {
        return window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    const localSettings = parseSettingsJson(localSettingsRaw);

    const [nativeTiresRaw, nativeSettingsRaw] = await Promise.all([
      loadNativePreference(TIRES_STORAGE_KEY),
      loadNativePreference(SETTINGS_STORAGE_KEY),
    ]);

    let finalTires = localTires;
    let finalSettings = localSettings;
    let restored = false;

    const hasLocalTires = Object.keys(localTires).length > 0;
    if (!hasLocalTires && nativeTiresRaw) {
      const parsedNativeTires = parseTiresJson(nativeTiresRaw);
      if (Object.keys(parsedNativeTires).length > 0) {
        finalTires = parsedNativeTires;
        restored = true;
        try {
          window.localStorage.setItem(
            TIRES_STORAGE_KEY,
            JSON.stringify(parsedNativeTires)
          );
        } catch {
          // იგნორირება
        }
      }
    } else if (hasLocalTires && !nativeTiresRaw) {
      void saveNativePreference(TIRES_STORAGE_KEY, JSON.stringify(localTires));
    }

    if (!localSettingsRaw && nativeSettingsRaw) {
      finalSettings = parseSettingsJson(nativeSettingsRaw);
      restored = true;
      try {
        window.localStorage.setItem(
          SETTINGS_STORAGE_KEY,
          JSON.stringify(finalSettings)
        );
      } catch {
        // იგნორირება
      }
    } else if (localSettingsRaw && !nativeSettingsRaw) {
      void saveNativePreference(
        SETTINGS_STORAGE_KEY,
        JSON.stringify(localSettings)
      );
    }

    return { tires: finalTires, settings: finalSettings, restored };
  },
};
