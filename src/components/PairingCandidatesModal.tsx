/**
 * Live BLE კანდიდატების მოდალი საბურავზე დიდხანს დაჭერისას (GitHub Dark სტილი).
 * - აჩვენებს ყველა აღმოჩენილ BLE მოწყობილობას დალაგებულს RSSI-ს კლებით (ახლოდან შორს).
 * - მოწყობილობა, რომელიც აკმაყოფილებს Settings-ის RSSI ზღვარს, ავტომატურად
 *   ინთება მწვანედ სიის თავში ღილაკით „შენახვა“.
 * - მომხმარებელი ერთი შეხებით ირჩევს და ინახავს ნებისმიერ სენსორს.
 */

import { useEffect } from 'react';
import { Radio, X } from 'lucide-react';
import {
  TIRE_LABELS,
  type PressureUnit,
  type TirePosition,
  type TireSensorData,
} from '../types/tpms';
import { formatPressure } from '../lib/tpmsProtocol';
import { formatBleRssi } from '../services/bleScanner';

interface PairingCandidatesModalProps {
  tirePosition: TirePosition | null;
  candidates: TireSensorData[];
  pairingRssiThreshold: number;
  pressureUnit: PressureUnit;
  assignedTireByMac: Record<string, TirePosition>;
  scanError: string | null;
  showSettingsLink: boolean;
  onOpenAppSettings: () => void;
  onSelectCandidate: (candidate: TireSensorData) => void;
  onClose: () => void;
}

function shortenHex(rawHex: string): string | null {
  const trimmed = rawHex.trim();
  if (!trimmed || trimmed === '—') return null;
  return trimmed.length > 34 ? `${trimmed.slice(0, 34)}…` : trimmed;
}

export function PairingCandidatesModal({
  tirePosition,
  candidates,
  pairingRssiThreshold,
  pressureUnit,
  assignedTireByMac,
  scanError,
  showSettingsLink,
  onOpenAppSettings,
  onSelectCandidate,
  onClose,
}: PairingCandidatesModalProps) {
  useEffect(() => {
    if (!tirePosition) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tirePosition, onClose]);

  if (!tirePosition) return null;

  // დალაგება RSSI-ს კლებით (ყველაზე ძლიერი / ახლო სიგნალი ყოველთვის პირველია)
  const sortedCandidates = [...candidates].sort((a, b) => {
    if (b.rssi !== a.rssi) return b.rssi - a.rssi;
    return b.lastUpdated - a.lastUpdated;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 p-3 backdrop-blur-xs"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpms-live-candidates-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-[420px] max-h-[82vh] flex-col overflow-hidden rounded-2xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3] shadow-2xl"
      >
        {/* ზედა ზოლი */}
        <div className="flex items-start justify-between gap-2 border-b border-[#21262D] px-4 py-3.5">
          <div className="min-w-0 space-y-1">
            <h2
              id="tpms-live-candidates-title"
              className="text-sm font-bold tracking-tight text-[#E6EDF3] leading-snug"
            >
              ნაპოვნი BLE მოწყობილობები (ახლოდან შორს)
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8B949E]">
              <span className="font-mono font-semibold text-[#58A6FF] whitespace-nowrap">
                {tirePosition} · {TIRE_LABELS[tirePosition]}
              </span>
              {!scanError && (
                <span className="inline-flex items-center gap-1 text-[#3FB950] whitespace-nowrap">
                  <Radio className="h-3 w-3 animate-pulse" aria-hidden="true" />
                  ზღვარი ≥ {formatBleRssi(pairingRssiThreshold)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="დახურვა"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8B949E] transition-colors hover:bg-[#21262D] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live სია */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden px-3.5 py-3 space-y-2">
          {scanError && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-xl border border-[#F85149]/50 bg-[#F85149]/10 p-3 text-xs text-[#F85149]"
            >
              <span className="break-words">{scanError}</span>
              {showSettingsLink && (
                <button
                  type="button"
                  onClick={onOpenAppSettings}
                  className="self-start rounded-lg border border-[#58A6FF]/50 bg-[#0D1117] px-2.5 py-1 text-xs font-medium text-[#58A6FF] cursor-pointer"
                >
                  პარამეტრების გახსნა
                </button>
              )}
            </div>
          )}

          {!scanError && sortedCandidates.length === 0 && (
            <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-[#21262D] bg-[#0D1117] px-4 py-8 text-center">
              <Radio
                className="h-5 w-5 animate-pulse text-[#3FB950]"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-[#E6EDF3]">
                ვეძებ ახლომდებარე BLE სიგნალებს...
              </p>
              <p className="text-[11px] text-[#8B949E]">
                მიადეთ ტელეფონი საბურავის სენსორს. ყველა დაჭერილი სიგნალი გამოჩნდება აქ.
              </p>
            </div>
          )}

          {sortedCandidates.map((candidate) => {
            const meetsThreshold = candidate.rssi >= pairingRssiThreshold;
            const hexPreview = shortenHex(candidate.rawHex);
            const assignedPos = assignedTireByMac[candidate.macAddress];
            const displayName = candidate.name?.trim() || 'უცნობი BLE';

            return (
              <div
                key={candidate.macAddress}
                onClick={() => onSelectCandidate(candidate)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectCandidate(candidate);
                  }
                }}
                className={`w-full rounded-xl border p-3 transition-colors cursor-pointer ${
                  meetsThreshold
                    ? 'border-[#3FB950] bg-[#12261E] hover:bg-[#163026]'
                    : 'border-[#30363D] bg-[#0D1117] hover:border-[#484F58] hover:bg-[#161B22]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  {/* მარცხენა ნაწილი: სახელი, MAC, HEX */}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-[#E6EDF3] truncate max-w-full">
                        {displayName}
                      </span>
                      {assignedPos && (
                        <span className="rounded border border-[#30363D] bg-[#161B22] px-1.5 py-0.5 font-mono text-[10px] text-[#8B949E] whitespace-nowrap shrink-0">
                          {assignedPos}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[11px]">
                      <span className="text-[#C9D1D9] whitespace-nowrap">
                        {candidate.macAddress}
                      </span>
                      <span
                        className={`font-bold tabular-nums whitespace-nowrap ${
                          meetsThreshold ? 'text-[#3FB950]' : 'text-[#8B949E]'
                        }`}
                      >
                        {formatBleRssi(candidate.rssi)}
                      </span>
                      {candidate.pressurePsi != null && (
                        <span className="text-[#58A6FF] tabular-nums whitespace-nowrap">
                          {formatPressure(candidate.pressurePsi, pressureUnit)}
                        </span>
                      )}
                    </div>

                    {hexPreview && (
                      <div className="font-mono text-[10px] text-[#8B949E] truncate">
                        HEX: {hexPreview}
                      </div>
                    )}
                  </div>

                  {/* მარჯვენა ნაწილი: ზღვარზე აინთება მწვანე ღილაკი „შენახვა“ */}
                  {meetsThreshold ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectCandidate(candidate);
                      }}
                      className="shrink-0 rounded-lg bg-[#238636] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] whitespace-nowrap cursor-pointer"
                    >
                      შენახვა
                    </button>
                  ) : (
                    <span className="shrink-0 text-[11px] font-medium text-[#8B949E] whitespace-nowrap">
                      არჩევა
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* ქვედა ზოლი */}
        <div className="flex items-center justify-between gap-2 border-t border-[#21262D] px-4 py-2.5 text-[11px] text-[#8B949E]">
          <span>ნაპოვნია: {sortedCandidates.length}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#C9D1D9] hover:text-[#E6EDF3] cursor-pointer"
          >
            გაჩერება
          </button>
        </div>
      </div>
    </div>
  );
}
