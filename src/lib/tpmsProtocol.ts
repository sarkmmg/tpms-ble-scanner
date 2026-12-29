import type { DecodedTpmsPayload, TirePosition } from '../types/tpms';

const PSI_PER_BAR = 14.5037738;
const PA_PER_PSI = 6894.75729;

export function psiToBar(psi: number): number {
  return Number((psi / PSI_PER_BAR).toFixed(2));
}

export function formatPressure(
  psi: number | null | undefined,
  unit: 'PSI' | 'BAR'
): string {
  if (psi == null || Number.isNaN(psi)) return '—';
  if (unit === 'BAR') {
    return `${psiToBar(psi).toFixed(2)} BAR`;
  }
  return `${psi.toFixed(1)} PSI`;
}

export function formatTimestamp(ts: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleTimeString('ka-GE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
}

function toLittleEndianInt32Hex(val: number): string {
  const buf = new ArrayBuffer(4);
  const view = new DataView(buf);
  view.setInt32(0, Math.round(val), true);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).toUpperCase().padStart(2, '0'))
    .join('');
}

function readLittleEndianInt32(bytes: Uint8Array, offset: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset + offset, 4);
  return view.getInt32(0, true);
}

/**
 * Encodes a realistic 16-byte BLE TPMS manufacturer payload (Company ID 0x0100)
 * matching common external/internal BLE TPMS advertisement frames:
 * [0..5] Sensor Address | [6..9] Pressure (Pa, LE i32) | [10..13] Temp (C*100, LE i32) | [14] Battery % | [15] Alarm
 */
export function encodeTpmsHex(
  macAddress: string,
  pressurePsi: number,
  temperatureC: number,
  batteryPct: number,
  alarmFlag = 0
): string {
  const macHex = macAddress.replace(/[^0-9A-Fa-f]/g, '').toUpperCase().padEnd(12, '0').slice(0, 12);
  const pressurePa = Math.round(pressurePsi * PA_PER_PSI);
  const tempHundredths = Math.round(temperatureC * 100);
  const batHex = Math.max(0, Math.min(100, Math.round(batteryPct)))
    .toString(16)
    .toUpperCase()
    .padStart(2, '0');
  const alarmHex = (alarmFlag ? 1 : 0).toString(16).toUpperCase().padStart(2, '0');

  return `0x0100: ${macHex}${toLittleEndianInt32Hex(pressurePa)}${toLittleEndianInt32Hex(tempHundredths)}${batHex}${alarmHex}`;
}

export function parseTpmsHex(rawInput: string): DecodedTpmsPayload {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === '—') {
    return {
      valid: false,
      companyId: '—',
      sensorIdHex: '—',
      pressurePsi: null,
      pressureBar: null,
      temperatureC: null,
      batteryPct: null,
      alarmActive: false,
      byteCount: 0,
      segments: [],
      error: 'ცარიელი HEX პაკეტი',
    };
  }

  let companyId = '0x0100';
  let payloadStr = trimmed;

  const firstEntry = trimmed.split('|')[0].trim();
  if (firstEntry.includes(':')) {
    const [cid, rest] = firstEntry.split(':');
    companyId = cid.trim().toUpperCase().replace('0X', '0x');
    payloadStr = rest.trim();
  }

  const cleanHex = payloadStr.replace(/[^0-9A-Fa-f]/g, '').toUpperCase();
  if (cleanHex.length < 2 || cleanHex.length % 2 !== 0) {
    return {
      valid: false,
      companyId,
      sensorIdHex: '—',
      pressurePsi: null,
      pressureBar: null,
      temperatureC: null,
      batteryPct: null,
      alarmActive: false,
      byteCount: Math.floor(cleanHex.length / 2),
      segments: [],
      error: 'არასწორი HEX ფორმატი (ბაიტების რაოდენობა უნდა იყოს ლუწი)',
    };
  }

  const byteCount = cleanHex.length / 2;
  const bytes = new Uint8Array(byteCount);
  for (let i = 0; i < byteCount; i++) {
    bytes[i] = parseInt(cleanHex.slice(i * 2, i * 2 + 2), 16);
  }

  if (byteCount < 16) {
    return {
      valid: false,
      companyId,
      sensorIdHex: cleanHex.slice(0, Math.min(12, cleanHex.length)),
      pressurePsi: null,
      pressureBar: null,
      temperatureC: null,
      batteryPct: null,
      alarmActive: false,
      byteCount,
      segments: [
        {
          label: 'უმი ბაიტები',
          bytes: cleanHex.match(/.{1,2}/g)?.join(' ') ?? cleanHex,
          value: `${byteCount} ბაიტი (TPMS დეკოდირებისთვის საჭიროა მინ. 16 ბაიტი)`,
        },
      ],
      error: `პაკეტი შეიცავს ${byteCount} ბაიტს — სტანდარტული BLE TPMS (0x0100) იყენებს 16 ბაიტს`,
    };
  }

  const sensorIdBytes = cleanHex.slice(0, 12);
  const sensorIdFormatted = sensorIdBytes.match(/.{1,2}/g)?.join(':') ?? sensorIdBytes;
  const pressurePa = readLittleEndianInt32(bytes, 6);
  const tempHundredths = readLittleEndianInt32(bytes, 10);
  const batteryPct = bytes[14];
  const alarmFlag = bytes[15];

  const pressurePsi =
    pressurePa >= 0 && pressurePa <= 1200000
      ? Number((pressurePa / PA_PER_PSI).toFixed(1))
      : null;
  const pressureBar = pressurePsi != null ? psiToBar(pressurePsi) : null;
  const temperatureC =
    tempHundredths >= -4000 && tempHundredths <= 12500
      ? Math.round(tempHundredths / 100)
      : null;

  return {
    valid: pressurePsi != null && temperatureC != null,
    companyId,
    sensorIdHex: sensorIdFormatted,
    pressurePsi,
    pressureBar,
    temperatureC,
    batteryPct: batteryPct <= 100 ? batteryPct : null,
    alarmActive: alarmFlag !== 0,
    byteCount,
    segments: [
      {
        label: 'სენსორის ID (ბაიტი 0–5)',
        bytes: sensorIdBytes.match(/.{1,2}/g)?.join(' ') ?? sensorIdBytes,
        value: sensorIdFormatted,
      },
      {
        label: 'წნევა (ბაიტი 6–9, LE)',
        bytes: cleanHex.slice(12, 20).match(/.{1,2}/g)?.join(' ') ?? '',
        value:
          pressurePsi != null
            ? `${pressurePa.toLocaleString('en-US')} Pa (${pressurePsi.toFixed(1)} PSI / ${pressureBar?.toFixed(2)} BAR)`
            : 'დიაპაზონს გარეთ',
      },
      {
        label: 'ტემპერატურა (ბაიტი 10–13, LE)',
        bytes: cleanHex.slice(20, 28).match(/.{1,2}/g)?.join(' ') ?? '',
        value: temperatureC != null ? `${(tempHundredths / 100).toFixed(1)} °C` : 'დიაპაზონს გარეთ',
      },
      {
        label: 'ბატარეა (ბაიტი 14)',
        bytes: cleanHex.slice(28, 30),
        value: batteryPct <= 100 ? `${batteryPct}%` : `0x${cleanHex.slice(28, 30)}`,
      },
      {
        label: 'გაფრთხილების ფლაგი (ბაიტი 15)',
        bytes: cleanHex.slice(30, 32),
        value: alarmFlag === 0 ? 'ნორმა (0x00)' : `გაფრთხილება (0x${cleanHex.slice(30, 32)})`,
      },
    ],
  };
}

export interface VirtualTpmsBeacon {
  position: TirePosition;
  macAddress: string;
  name: string;
  pressurePsi: number;
  temperatureC: number;
  batteryPct: number;
}

export const VIRTUAL_VEHICLE_BEACONS: Record<TirePosition, VirtualTpmsBeacon> = {
  FL: {
    position: 'FL',
    macAddress: '80:EA:CA:10:A4:19',
    name: 'TPMS1_10A419',
    pressurePsi: 33.4,
    temperatureC: 27,
    batteryPct: 94,
  },
  FR: {
    position: 'FR',
    macAddress: '80:EA:CA:20:B8:42',
    name: 'TPMS2_20B842',
    pressurePsi: 33.1,
    temperatureC: 28,
    batteryPct: 91,
  },
  RL: {
    position: 'RL',
    macAddress: '80:EA:CA:30:C2:0F',
    name: 'TPMS3_30C20F',
    pressurePsi: 31.8,
    temperatureC: 25,
    batteryPct: 87,
  },
  RR: {
    position: 'RR',
    macAddress: '80:EA:CA:40:D9:7E',
    name: 'TPMS4_40D97E',
    pressurePsi: 27.6,
    temperatureC: 30,
    batteryPct: 68,
  },
};

export const AMBIENT_NOISE_BEACONS = [
  {
    macAddress: '4C:21:9B:77:01:3A',
    name: 'CarBT_Audio',
    baseRssi: -74,
    rawHex: '0x004C: 0215E2C56DB5DFFB48D2B060D0F5A71096E0',
  },
  {
    macAddress: 'E4:5F:01:88:2C:11',
    name: 'BLE_KeyFob',
    baseRssi: -69,
    rawHex: '0x0059: 01A004FF9201',
  },
];

/**
 * Log-distance RF path loss approximation (cm -> dBm).
 * 5 cm  -> ~ -40 dBm
 * 15 cm -> ~ -48 dBm
 * 45 cm -> ~ -58 dBm
 * 120 cm -> ~ -71 dBm
 */
export function computeRssiFromDistanceCm(distanceCm: number): number {
  const clamped = Math.max(4, Math.min(200, distanceCm));
  const refDistanceCm = 5;
  const txPowerAt5Cm = -40;
  const pathLossExponent = 2.05;
  const ideal = txPowerAt5Cm - 10 * pathLossExponent * Math.log10(clamped / refDistanceCm);
  const jitter = (Math.random() - 0.5) * 3.4;
  return Math.round(Math.max(-95, Math.min(-32, ideal + jitter)));
}

export function estimateDistanceCmFromRssi(rssi: number): string {
  if (rssi >= -45) return '~5–12 სმ';
  if (rssi >= -55) return '~15–35 სმ';
  if (rssi >= -65) return '~40–90 სმ';
  return '> 1.0 მ';
}
