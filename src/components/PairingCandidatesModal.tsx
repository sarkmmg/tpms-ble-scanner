/**
 * Live BLE კანდიდატების მოდალი საბურავზე დიდხანს დაჭერისას (GitHub Dark სტილი).
 * - მობილურზე სრული სიგანით, ჰორიზონტალური სქროლის გარეშე (w-full max-w-full overflow-x-hidden min-w-0).
 * - თითოეული კანდიდატის ბარათი ვერტიკალურია (flex flex-col gap-2 w-full min-w-0 p-3 rounded-xl).
 * - დალაგებულია RSSI-ს კლებით (+8 dBm > -35 dBm > -65 dBm); პირველს აქვს მწვანე ბეიჯი „ყველაზე ახლოს“.
 * - თითოეულ ბარათზე ჩანს RSSI + სიგნალის ზოლი, მიახლოებითი მანძილი, სახელი, სრული MAC,
 *   დეკოდირებული წნევა/ელემენტი და RAW HEX პაკეტი „HEX კოპირება“ ღილაკით.
 */

import { useEffect, useState } from 'react';
import { Check, Copy, Radio, X } from 'lucide-react';
import {
  TIRE_LABELS,
  type PressureUnit,
  type TirePosition,
  type TireSensorData,
} from '../types/tpms';
import { formatPressure } from '../lib/tpmsProtocol';
import {
  estimateRssiProximity,
  formatBleRssi,
  formatRawHexSpaced,
} from '../services/bleScanner';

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
  const [copiedMacHex, setCopiedMacHex] = useState<string | null>(null);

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

  // დალაგება RSSI-ს კლებით (ყველაზე ძლიერი / ყველაზე დიდი რიცხვი ყოველთვის სულ ზემოთ)
  const sortedCandidates = [...candidates].sort((a, b) => {
    if (b.rssi !== a.rssi) return b.rssi - a.rssi;
    return b.lastUpdated - a.lastUpdated;
  });

  const handleCopyHex = async (
    e: React.MouseEvent<HTMLButtonElement>,
    mac: string,
    hexText: string
  ) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(hexText);
      setCopiedMacHex(mac);
      window.setTimeout(() => {
        setCopiedMacHex((curr) => (curr === mac ? null : curr));
      }, 1500);
    } catch {
      // იგნორირება
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex w-full max-w-full box-border items-end sm:items-center justify-center bg-black/75 p-2.5 overflow-x-hidden backdrop-blur-xs"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpms-live-candidates-title"
        onClick={(e) => e.stopPropagation()}
        className="flex w-full max-w-full sm:max-w-[420px] max-h-[86vh] min-w-0 box-border flex-col overflow-hidden rounded-2xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3] shadow-2xl"
      >
        {/* ზედა ზოლი */}
        <div className="flex w-full min-w-0 items-start justify-between gap-2 border-b border-[#21262D] px-3.5 py-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2
              id="tpms-live-candidates-title"
              className="text-sm font-bold tracking-tight text-[#E6EDF3] leading-snug break-words"
            >
              ნაპოვნი BLE მოწყობილობები (ახლოდან შორს)
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#8B949E]">
              <span className="font-mono font-semibold text-[#58A6FF] whitespace-nowrap">
                {tirePosition} · {TIRE_LABELS[tirePosition]}
              </span>
              {!scanError && (
                <span className="inline-flex items-center gap-1 text-[#3FB950] whitespace-nowrap">
                  <Radio className="h-3 w-3 animate-pulse shrink-0" aria-hidden="true" />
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

        {/* Live სიის კონტეინერი — სრული სიგანით, ჰორიზონტალური სქროლის გარეშე */}
        <div className="w-full max-w-full flex-1 overflow-y-auto overflow-x-hidden min-w-0 px-3 py-3 space-y-2.5">
          {scanError && (
            <div
              role="alert"
              className="flex w-full min-w-0 flex-col gap-2 overflow-hidden rounded-xl border border-[#F85149]/50 bg-[#F85149]/10 p-3 text-xs text-[#F85149]"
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
            <div className="flex w-full min-w-0 flex-col items-center justify-center gap-2 rounded-xl border border-[#21262D] bg-[#0D1117] px-4 py-8 text-center">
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

          {sortedCandidates.map((candidate, index) => {
            const isClosest = index === 0;
            const meetsThreshold = candidate.rssi >= pairingRssiThreshold;
            const proximity = estimateRssiProximity(candidate.rssi);
            const spacedHex = formatRawHexSpaced(candidate.rawHex);
            const assignedPos = assignedTireByMac[candidate.macAddress];
            const displayName = candidate.name?.trim() || 'უცნობი BLE';
            const hasDecodedMetrics =
              candidate.pressurePsi != null || candidate.batteryPct != null;
            const isHexCopied = copiedMacHex === candidate.macAddress;

            return (
              <div
                key={candidate.macAddress}
                className={`flex flex-col gap-2 w-full min-w-0 overflow-hidden rounded-xl border p-3 transition-colors ${
                  meetsThreshold || isClosest
                    ? 'border-[#3FB950] bg-[#12261E]/85'
                    : 'border-[#30363D] bg-[#0D1117]'
                }`}
              >
                {/* 1. სახელი და ბეიჯები („ყველაზე ახლოს“ + თუ უკვე შენახულია) */}
                <div className="flex flex-wrap items-center justify-between gap-1.5 w-full min-w-0">
                  <span className="text-xs font-bold text-[#E6EDF3] break-words min-w-0">
                    {displayName}
                  </span>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {isClosest && (
                      <span className="rounded-md border border-[#3FB950]/70 bg-[#238636]/25 px-2 py-0.5 text-[10px] font-semibold text-[#3FB950] whitespace-nowrap">
                        ყველაზე ახლოს
                      </span>
                    )}
                    {assignedPos && (
                      <span className="rounded-md border border-[#30363D] bg-[#161B22] px-1.5 py-0.5 font-mono text-[10px] text-[#8B949E] whitespace-nowrap">
                        {assignedPos}
                      </span>
                    )}
                  </div>
                </div>

                {/* 2. სრული MAC მისამართი */}
                <div className="w-full min-w-0 font-mono text-[11px] text-[#C9D1D9] break-all">
                  {candidate.macAddress}
                </div>

                {/* 3. RSSI, მიახლოებითი მანძილი და სიგნალის ფერადი ზოლი */}
                <div className="flex flex-col gap-1 w-full min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span
                      className={`font-mono font-bold tabular-nums whitespace-nowrap ${proximity.colorClass}`}
                    >
                      {formatBleRssi(candidate.rssi)}
                    </span>
                    <span className="font-mono text-[11px] text-[#C9D1D9] whitespace-nowrap">
                      {proximity.distanceLabel}
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#21262D]">
                    <div
                      className={`h-full rounded-full transition-[width] duration-200 ${proximity.barColorClass}`}
                      style={{ width: `${proximity.barPercent}%` }}
                    />
                  </div>
                </div>

                {/* 4. წნევა / ელემენტი (თუ პარსერმა უკვე ამოიცნო) */}
                {hasDecodedMetrics && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono">
                    {candidate.pressurePsi != null && (
                      <span className="font-semibold text-[#3FB950] whitespace-nowrap">
                        წნევა: {formatPressure(candidate.pressurePsi, pressureUnit)}
                      </span>
                    )}
                    {candidate.batteryPct != null && (
                      <span
                        className={`font-semibold whitespace-nowrap ${
                          candidate.batteryPct < 20
                            ? 'text-[#F85149]'
                            : 'text-[#3FB950]'
                        }`}
                      >
                        ელემენტი: {candidate.batteryPct}%
                      </span>
                    )}
                  </div>
                )}

                {/* 5. RAW HEX (manufacturerSpecificData) + „HEX კოპირება“ ღილაკი */}
                {spacedHex ? (
                  <div className="flex flex-col gap-1.5 w-full min-w-0 rounded-lg border border-[#21262D] bg-[#0D1117]/90 p-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-medium text-[#8B949E]">
                        RAW HEX
                      </span>
                      <button
                        type="button"
                        onClick={(e) =>
                          void handleCopyHex(e, candidate.macAddress, spacedHex)
                        }
                        className="inline-flex items-center gap-1 rounded border border-[#30363D] bg-[#161B22] px-2 py-0.5 text-[10px] font-medium text-[#58A6FF] transition-colors hover:border-[#58A6FF]/60 whitespace-nowrap cursor-pointer"
                      >
                        {isHexCopied ? (
                          <>
                            <Check className="h-3 w-3 text-[#3FB950]" aria-hidden="true" />
                            <span className="text-[#3FB950]">დაკოპირდა</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" aria-hidden="true" />
                            HEX კოპირება
                          </>
                        )}
                      </button>
                    </div>
                    <div className="w-full min-w-0 font-mono text-[10px] leading-relaxed text-[#C9D1D9] break-all whitespace-pre-wrap">
                      {spacedHex}
                    </div>
                  </div>
                ) : (
                  <div className="text-[10px] font-mono text-[#8B949E]">
                    RAW HEX: არ მოიცავს manufacturer მონაცემს
                  </div>
                )}

                {/* 6. სრული სიგანის არჩევის / შენახვის ღილაკი */}
                <button
                  type="button"
                  onClick={() => onSelectCandidate(candidate)}
                  className={`w-full rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    meetsThreshold || isClosest
                      ? 'bg-[#238636] text-white hover:bg-[#2EA043]'
                      : 'border border-[#30363D] bg-[#161B22] text-[#E6EDF3] hover:border-[#484F58] hover:bg-[#21262D]'
                  }`}
                >
                  {meetsThreshold ? 'შენახვა' : 'არჩევა'}
                </button>
              </div>
            );
          })}
        </div>

        {/* ქვედა ზოლი */}
        <div className="flex w-full min-w-0 items-center justify-between gap-2 border-t border-[#21262D] px-3.5 py-2.5 text-[11px] text-[#8B949E]">
          <span className="whitespace-nowrap">ნაპოვნია: {sortedCandidates.length}</span>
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
