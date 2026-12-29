import { TIRE_POSITIONS, type TirePosition, type TireSensorData } from '../types/tpms';

const STORAGE_KEY = 'tpms_prefs';

type StoredTireMap = Partial<Record<TirePosition, TireSensorData>>;

export const tpmsStorage = {
  loadAllTires(): StoredTireMap {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      const result: StoredTireMap = {};
      for (const pos of TIRE_POSITIONS) {
        const entry = parsed[pos] as Partial<TireSensorData> | undefined;
        if (entry && typeof entry.macAddress === 'string') {
          result[pos] = {
            macAddress: entry.macAddress,
            name: typeof entry.name === 'string' ? entry.name : 'TPMS Sensor',
            rssi: typeof entry.rssi === 'number' ? entry.rssi : -100,
            rawHex: typeof entry.rawHex === 'string' ? entry.rawHex : '—',
            pressurePsi: typeof entry.pressurePsi === 'number' ? entry.pressurePsi : null,
            temperatureC: typeof entry.temperatureC === 'number' ? entry.temperatureC : null,
            batteryPct: typeof entry.batteryPct === 'number' ? entry.batteryPct : null,
            lastUpdated: typeof entry.lastUpdated === 'number' ? entry.lastUpdated : 0,
          };
        }
      }
      return result;
    } catch {
      return {};
    }
  },

  saveTire(position: TirePosition, data: TireSensorData): void {
    try {
      const current = this.loadAllTires();
      current[position] = data;
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Storage quota or restricted iframe mode
    }
  },

  removeTire(position: TirePosition): void {
    try {
      const current = this.loadAllTires();
      delete current[position];
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage write errors
    }
  },

  clearAll(): void {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage remove errors
    }
  },
};
