import { useMemo, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import {
  TIRE_LABELS,
  TIRE_POSITIONS,
  type BlePacketLog,
  type PressureUnit,
  type TirePosition,
  type TireSensorData,
} from '../types/tpms';
import {
  encodeTpmsHex,
  formatPressure,
  formatTimestamp,
  parseTpmsHex,
  VIRTUAL_VEHICLE_BEACONS,
} from '../lib/tpmsProtocol';

interface PacketInspectorViewProps {
  packets: BlePacketLog[];
  pressureUnit: PressureUnit;
  onClearPackets: () => void;
  onAssignManualSensor: (position: TirePosition, sensor: TireSensorData) => void;
}

type PacketFilter = 'all' | 'passed' | 'rejected';

const DEFAULT_SAMPLE_HEX = encodeTpmsHex(
  VIRTUAL_VEHICLE_BEACONS.FL.macAddress,
  VIRTUAL_VEHICLE_BEACONS.FL.pressurePsi,
  VIRTUAL_VEHICLE_BEACONS.FL.temperatureC,
  VIRTUAL_VEHICLE_BEACONS.FL.batteryPct,
  0
);

export function PacketInspectorView({
  packets,
  pressureUnit,
  onClearPackets,
  onAssignManualSensor,
}: PacketInspectorViewProps) {
  const [hexInput, setHexInput] = useState(DEFAULT_SAMPLE_HEX);
  const [assignTarget, setAssignTarget] = useState<TirePosition>('FL');
  const [filter, setFilter] = useState<PacketFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [assignedFeedback, setAssignedFeedback] = useState<string | null>(null);

  const decoded = useMemo(() => parseTpmsHex(hexInput), [hexInput]);

  const filteredPackets = useMemo(() => {
    if (filter === 'passed') return packets.filter((p) => p.passed);
    if (filter === 'rejected') return packets.filter((p) => !p.passed);
    return packets;
  }, [packets, filter]);

  const handleCopyHex = async (id: string, hex: string) => {
    try {
      await navigator.clipboard.writeText(hex);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const handleAssignDecoded = () => {
    if (!decoded.valid) return;
    const sensor: TireSensorData = {
      macAddress: decoded.sensorIdHex,
      name: `TPMS_${decoded.sensorIdHex.replace(/:/g, '').slice(-6)}`,
      rssi: -48,
      rawHex: hexInput.trim(),
      pressurePsi: decoded.pressurePsi,
      temperatureC: decoded.temperatureC,
      batteryPct: decoded.batteryPct,
      lastUpdated: Date.now(),
    };
    onAssignManualSensor(assignTarget, sensor);
    setAssignedFeedback(`${TIRE_LABELS[assignTarget]} (${assignTarget}) განახლდა HEX პაკეტიდან`);
    setTimeout(() => setAssignedFeedback(null), 2600);
  };

  return (
    <div className="space-y-6">
      {/* HEX Decoder Workspace */}
      <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-4 pb-4 border-b border-[#21262D]">
          <div>
            <h1 className="text-base font-semibold text-[#E6EDF3]">
              TPMS Manufacturer HEX დეკოდერი
            </h1>
            <p className="mt-1 text-xs text-[#8B949E]">
              ჩასვი BleTpmsScanner.kt-ის მიერ წაკითხული rawHex სტრიქონი (მაგ. 0x0100: ...) ბაიტების გასაშიფრად
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[#8B949E]">ნიმუშები:</span>
            {TIRE_POSITIONS.map((pos) => {
              const b = VIRTUAL_VEHICLE_BEACONS[pos];
              return (
                <button
                  key={pos}
                  type="button"
                  onClick={() =>
                    setHexInput(
                      encodeTpmsHex(
                        b.macAddress,
                        b.pressurePsi,
                        b.temperatureC,
                        b.batteryPct,
                        pos === 'RR' ? 1 : 0
                      )
                    )
                  }
                  className="px-2.5 py-1 rounded-md border border-[#30363D] bg-[#0D1117] font-mono text-xs text-[#C9D1D9] hover:border-[#58A6FF] hover:text-[#E6EDF3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {pos} ({b.pressurePsi} PSI)
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-5 lg:grid-cols-[1fr_360px]">
          <div className="space-y-4">
            <div>
              <label
                htmlFor="tpms-hex-input"
                className="block text-xs font-medium text-[#C9D1D9] mb-1.5"
              >
                Manufacturer Specific Data (HEX)
              </label>
              <input
                id="tpms-hex-input"
                type="text"
                value={hexInput}
                onChange={(e) => setHexInput(e.target.value)}
                spellCheck={false}
                placeholder="0x0100: 80EACA10A419..."
                className="w-full rounded-lg border border-[#30363D] bg-[#0D1117] px-3.5 py-2.5 font-mono text-sm text-[#E6EDF3] placeholder-[#484F58] focus:border-[#58A6FF] focus:outline-none"
              />
            </div>

            {decoded.error ? (
              <p className="text-xs text-[#F85149]">{decoded.error}</p>
            ) : null}

            {/* Byte segments table */}
            {decoded.segments.length > 0 && (
              <div className="overflow-x-auto border border-[#21262D] rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-[#21262D] bg-[#0D1117] text-[#8B949E]">
                    <tr>
                      <th className="px-3.5 py-2.5 font-medium">ველი</th>
                      <th className="px-3.5 py-2.5 font-medium">ბაიტები</th>
                      <th className="px-3.5 py-2.5 font-medium">გაშიფრული მნიშვნელობა</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#21262D] font-mono tabular-nums">
                    {decoded.segments.map((seg) => (
                      <tr key={seg.label}>
                        <td className="px-3.5 py-2.5 font-sans text-[#C9D1D9] whitespace-nowrap">
                          {seg.label}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#58A6FF] whitespace-nowrap">
                          {seg.bytes}
                        </td>
                        <td className="px-3.5 py-2.5 text-[#E6EDF3]">
                          {seg.value}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Decoded Summary & Manual Assign */}
          <div className="flex flex-col justify-between rounded-lg border border-[#21262D] bg-[#0D1117] p-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between text-xs text-[#8B949E]">
                <span>Company ID: {decoded.companyId}</span>
                <span>{decoded.byteCount} ბაიტი</span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="block text-[11px] text-[#8B949E]">წნევა</span>
                  <span className="font-mono text-2xl font-bold text-[#E6EDF3] tabular-nums">
                    {decoded.pressurePsi != null
                      ? formatPressure(decoded.pressurePsi, pressureUnit).split(' ')[0]
                      : '—'}
                  </span>
                  <span className="ml-1 font-mono text-xs text-[#8B949E]">
                    {pressureUnit}
                  </span>
                </div>
                <div>
                  <span className="block text-[11px] text-[#8B949E]">ტემპერატურა</span>
                  <span className="font-mono text-2xl font-bold text-[#E6EDF3] tabular-nums">
                    {decoded.temperatureC != null ? decoded.temperatureC : '—'}
                  </span>
                  <span className="ml-1 font-mono text-xs text-[#8B949E]">°C</span>
                </div>
              </div>

              <div className="pt-2 border-t border-[#21262D] space-y-1 text-xs font-mono">
                <div className="flex justify-between">
                  <span className="font-sans text-[#8B949E]">სენსორის MAC</span>
                  <span className="text-[#E6EDF3]">{decoded.sensorIdHex}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-[#8B949E]">ბატარეა</span>
                  <span className="text-[#3FB950]">
                    {decoded.batteryPct != null ? `${decoded.batteryPct}%` : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-sans text-[#8B949E]">სტატუსი</span>
                  <span className={decoded.alarmActive ? 'text-[#D29922]' : 'text-[#3FB950]'}>
                    {decoded.alarmActive ? 'გაფრთხილება (დაბალი წნევა)' : 'ნორმალური'}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-[#21262D] space-y-2.5">
              <div className="flex items-center gap-2">
                <select
                  value={assignTarget}
                  onChange={(e) => setAssignTarget(e.target.value as TirePosition)}
                  aria-label="აირჩიე საბურავი მინიჭებისთვის"
                  className="rounded-lg border border-[#30363D] bg-[#161B22] px-2.5 py-2 text-xs text-[#E6EDF3] focus:border-[#58A6FF] focus:outline-none"
                >
                  {TIRE_POSITIONS.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos} — {TIRE_LABELS[pos]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!decoded.valid}
                  onClick={handleAssignDecoded}
                  className="flex-1 rounded-lg bg-[#238636] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#2EA043] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap cursor-pointer"
                >
                  საბურავზე მიბმა
                </button>
              </div>
              {assignedFeedback && (
                <p className="text-xs text-[#3FB950]">{assignedFeedback}</p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Captured BLE Packets Table */}
      <section className="rounded-xl border border-[#30363D] bg-[#161B22]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#21262D] px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF3]">
              მიღებული BLE პაკეტების ჟურნალი
            </h2>
            <p className="mt-0.5 text-xs text-[#8B949E]">
              სულ ჩანაწერი: {packets.length}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#0D1117] p-1 border border-[#21262D]">
              {(
                [
                  ['all', 'ყველა'],
                  ['passed', 'მიღებული'],
                  ['rejected', 'გაფილტრული'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    filter === key
                      ? 'bg-[#21262D] text-[#E6EDF3]'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={onClearPackets}
              disabled={packets.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] px-3 py-1.5 text-xs font-medium text-[#C9D1D9] hover:border-[#484F58] hover:text-[#E6EDF3] disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              ლოგის წაშლა
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          {filteredPackets.length === 0 ? (
            <div className="px-5 py-12 text-center text-xs text-[#8B949E]">
              პაკეტები ჯერ არ დაფიქსირებულა. გადადი „სკანერი“ განყოფილებაში და დაიწყე BLE სკანირება.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#21262D] bg-[#0D1117]/70 text-[#8B949E]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">დრო</th>
                  <th className="px-4 py-2.5 font-medium">MAC მისამართი</th>
                  <th className="px-4 py-2.5 font-medium">მოწყობილობა</th>
                  <th className="px-4 py-2.5 font-medium">RSSI</th>
                  <th className="px-4 py-2.5 font-medium">შედეგი</th>
                  <th className="px-4 py-2.5 font-medium">Manufacturer HEX</th>
                  <th className="px-4 py-2.5 font-medium text-right">ქმედება</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#21262D] font-mono tabular-nums">
                {filteredPackets.map((pkt) => (
                  <tr
                    key={pkt.id}
                    className="hover:bg-[#0D1117]/50 transition-colors"
                  >
                    <td className="px-4 py-2.5 text-[#8B949E] whitespace-nowrap">
                      {formatTimestamp(pkt.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-[#E6EDF3] whitespace-nowrap">
                      {pkt.macAddress}
                    </td>
                    <td className="px-4 py-2.5 font-sans text-[#C9D1D9] whitespace-nowrap">
                      {pkt.name}
                    </td>
                    <td
                      className={`px-4 py-2.5 whitespace-nowrap ${
                        pkt.rssi >= pkt.threshold ? 'text-[#3FB950]' : 'text-[#8B949E]'
                      }`}
                    >
                      {pkt.rssi} dBm
                    </td>
                    <td className="px-4 py-2.5 font-sans whitespace-nowrap">
                      {pkt.assignedTo ? (
                        <span className="text-[#3FB950]">
                          შენახულია ({pkt.assignedTo})
                        </span>
                      ) : pkt.rejectReason ? (
                        <span className="text-[#8B949E]">{pkt.rejectReason}</span>
                      ) : (
                        <span className="text-[#58A6FF]">ზღვარზე მეტი</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-[#8B949E] max-w-[260px] truncate">
                      {pkt.rawHex}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2 font-sans">
                        <button
                          type="button"
                          onClick={() => setHexInput(pkt.rawHex)}
                          className="text-[#58A6FF] hover:underline cursor-pointer"
                        >
                          დეკოდირება
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyHex(pkt.id, pkt.rawHex)}
                          aria-label="HEX კოპირება"
                          className="text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                        >
                          {copiedId === pkt.id ? (
                            <Check className="w-3.5 h-3.5 text-[#3FB950]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
