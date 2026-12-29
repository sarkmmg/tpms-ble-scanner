/**
 * TPMS BLE სკანერი — სუფთა მობილური ინტერფეისი (w-full max-w-md mx-auto overflow-x-hidden).
 * - ყველა კონფიგურაცია (RSSI ზღვრები, PSI/BAR, მინ. წნევა, განახლება) ერთიან ⚙️ Settings მოდალშია.
 * - საბურავზე დიდხანს დაჭერისას იხსნება Live BLE კანდიდატების სია (ახლოდან შორს),
 *   სადაც ზღვარზე მყოფი სიგნალი მწვანედ ინთება ღილაკით „შენახვა“ და ნებისმიერი ირჩევა 1 შეხებით.
 * - ფერადი სტატუსები: წითელი (#F85149) ხარვეზზე/დაბალ წნევაზე/ელემენტზე, მწვანე (#3FB950) ნორმაზე.
 * - მუდმივი შენახვა (localStorage + Android SharedPreferences) ოთხივე საბურავისა და პარამეტრებისთვის.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Check, Copy, Download, Settings, Trash2, X } from 'lucide-react';
import {
  TIRE_LABELS,
  type MetricHealthState,
  type TirePosition,
  type TireSensorData,
  type TpmsSettings,
} from './types/tpms';
import { formatPressure, formatTimestamp } from './lib/tpmsProtocol';
import { evaluateTireHealth, tpmsStorage } from './lib/tpmsStorage';
import { downloadAndroidProjectZip } from './lib/androidProjectFiles';
import {
  formatBleRssi,
  formatRawHexSpaced,
  isValidBleRssi,
  startKnownSensorsMonitoring,
  startLivePairingDiscovery,
  type BleScanSession,
} from './services/bleScanner';
import { openAndroidAppSettings } from './services/permissions';
import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  getCurrentAppVersion,
  notifyOtaAppReady,
  type OtaApplyProgress,
  type OtaUpdateCheckResult,
} from './services/updater';
import { MobileVehicleView } from './components/MobileVehicleView';
import { PairingCandidatesModal } from './components/PairingCandidatesModal';
import { SettingsModal } from './components/SettingsModal';
import { UpdateModal, type UpdateModalMode } from './components/UpdateModal';

function metricTextColor(state: MetricHealthState): string {
  if (state === 'alert') return 'text-[#F85149]';
  if (state === 'ok') return 'text-[#3FB950]';
  return 'text-[#E6EDF3]';
}

export default function App() {
  const [tires, setTires] = useState<Partial<Record<TirePosition, TireSensorData>>>(
    () => tpmsStorage.loadAllTires()
  );
  const [settings, setSettings] = useState<TpmsSettings>(() =>
    tpmsStorage.loadSettings()
  );
  const [selectedTire, setSelectedTire] = useState<TirePosition>('FL');
  const [pairingTire, setPairingTire] = useState<TirePosition | null>(null);
  const [liveCandidates, setLiveCandidates] = useState<
    Record<string, TireSensorData>
  >({});
  const [pairingScanError, setPairingScanError] = useState<string | null>(null);
  const [justPairedTire, setJustPairedTire] = useState<TirePosition | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [showSettingsLink, setShowSettingsLink] = useState(false);
  const [copiedMac, setCopiedMac] = useState(false);
  const [copiedHex, setCopiedHex] = useState(false);

  // უხმაურო OTA განახლების მდგომარეობა
  const [otaResult, setOtaResult] = useState<OtaUpdateCheckResult | null>(null);
  const [isUpdateModalOpen, setIsUpdateModalOpen] = useState(false);
  const [updateModalMode, setUpdateModalMode] = useState<UpdateModalMode>('available');
  const [isApplyingOta, setIsApplyingOta] = useState(false);
  const [otaProgress, setOtaProgress] = useState<OtaApplyProgress | null>(null);
  const [otaError, setOtaError] = useState<string | null>(null);

  const pairingSessionRef = useRef<BleScanSession | null>(null);
  const monitoringSessionRef = useRef<BleScanSession | null>(null);
  const tiresRef = useRef(tires);
  tiresRef.current = tires;

  const stopPairing = useCallback(async () => {
    const session = pairingSessionRef.current;
    pairingSessionRef.current = null;
    setPairingTire(null);
    setLiveCandidates({});
    setPairingScanError(null);
    if (session) {
      await session.stop();
    }
  }, []);

  // გაშვებისას: native მეხსიერებიდან მონაცემების აღდგენა + Capgo მზადყოფნა და OTA შემოწმება
  useEffect(() => {
    let active = true;

    void tpmsStorage.hydrateFromNative().then((hydrated) => {
      if (!active || !hydrated.restored) return;
      setTires(hydrated.tires);
      setSettings(hydrated.settings);
    });

    void notifyOtaAppReady();

    if (Capacitor.isNativePlatform()) {
      void checkForOtaUpdate()
        .then((res) => {
          if (active && res.hasUpdate && res.distZipUrl) {
            setOtaResult(res);
            setUpdateModalMode('available');
            setIsUpdateModalOpen(true);
          }
        })
        .catch(() => {
          // ფონური შემოწმების შეცდომა არ აფერხებს აპლიკაციას
        });
    }

    return () => {
      active = false;
      void pairingSessionRef.current?.stop();
      void monitoringSessionRef.current?.stop();
    };
  }, []);

  // მონიტორინგის რეჟიმი: უკვე შენახული MAC მისამართების კითხვა პარამეტრებში მითითებულ RSSI-ზე
  const knownMacKey = Object.values(tires)
    .map((t) => t?.macAddress)
    .filter((m): m is string => Boolean(m))
    .sort()
    .join(',');

  useEffect(() => {
    if (pairingTire !== null || !knownMacKey) {
      void monitoringSessionRef.current?.stop();
      monitoringSessionRef.current = null;
      return;
    }

    let cancelled = false;
    const knownMacs = knownMacKey.split(',');

    void startKnownSensorsMonitoring({
      knownMacs,
      minRssi: settings.monitoringRssi,
      onSensorUpdate: (updated) => {
        if (cancelled) return;
        const match = (
          Object.entries(tiresRef.current) as Array<[TirePosition, TireSensorData]>
        ).find(([, existing]) => existing.macAddress === updated.macAddress);

        if (!match) return;
        const [pos, prev] = match;
        const merged: TireSensorData = {
          ...prev,
          ...updated,
          name:
            updated.name && updated.name !== 'უცნობი BLE'
              ? updated.name
              : prev.name,
          pressurePsi: updated.pressurePsi ?? prev.pressurePsi,
          temperatureC: updated.temperatureC ?? prev.temperatureC,
          batteryPct: updated.batteryPct ?? prev.batteryPct,
          alarmActive: updated.alarmActive ?? prev.alarmActive,
        };
        tpmsStorage.saveTire(pos, merged);
        setTires((curr) => ({ ...curr, [pos]: merged }));
      },
    }).then((session) => {
      if (cancelled) {
        void session?.stop();
      } else {
        monitoringSessionRef.current = session;
      }
    });

    return () => {
      cancelled = true;
      void monitoringSessionRef.current?.stop();
      monitoringSessionRef.current = null;
    };
  }, [pairingTire, knownMacKey, settings.monitoringRssi]);

  // ერთხელ შეხება ან S Pen Hover — სკანირების გარეშე მხოლოდ ინფორმაციის ჩვენება
  const handleInspectTire = useCallback((pos: TirePosition) => {
    setSelectedTire(pos);
  }, []);

  // დიდხანს დაჭერა (~600ms) — ხსნის Live BLE კანდიდატების მოდალს და უშვებს უწყვეტ სკანირებას
  const handleLongPressPair = useCallback(
    async (pos: TirePosition) => {
      setSelectedTire(pos);
      setNotice(null);
      setShowSettingsLink(false);

      if (pairingTire === pos) {
        await stopPairing();
        return;
      }

      await stopPairing();
      await monitoringSessionRef.current?.stop();
      monitoringSessionRef.current = null;

      setLiveCandidates({});
      setPairingScanError(null);
      setPairingTire(pos);

      const session = await startLivePairingDiscovery({
        rssiThreshold: settings.pairingRssi,
        onCandidateDetected: (candidate) => {
          setLiveCandidates((prev) => {
            const existing = prev[candidate.macAddress];
            const merged: TireSensorData = existing
              ? {
                  ...existing,
                  ...candidate,
                  name:
                    candidate.name && candidate.name !== 'უცნობი BLE'
                      ? candidate.name
                      : existing.name,
                  rawHex:
                    candidate.rawHex && candidate.rawHex !== '—'
                      ? candidate.rawHex
                      : existing.rawHex,
                  pressurePsi: candidate.pressurePsi ?? existing.pressurePsi,
                  temperatureC: candidate.temperatureC ?? existing.temperatureC,
                  batteryPct: candidate.batteryPct ?? existing.batteryPct,
                }
              : candidate;
            return {
              ...prev,
              [candidate.macAddress]: merged,
            };
          });
        },
        onError: (msg) => {
          pairingSessionRef.current = null;
          setPairingScanError(msg);
          setShowSettingsLink(msg.includes('ნებართვა'));
        },
      });

      if (session) {
        pairingSessionRef.current = session;
      }
    },
    [pairingTire, settings.pairingRssi, stopPairing]
  );

  // Live სიიდან 1 შეხებით არჩევა და შენახვა არჩეულ საბურავზე
  const handleSelectCandidate = useCallback(
    async (candidate: TireSensorData) => {
      const targetPos = pairingTire;
      if (!targetPos) return;

      await stopPairing();
      tpmsStorage.saveTire(targetPos, candidate);
      setTires((prev) => ({ ...prev, [targetPos]: candidate }));
      setSelectedTire(targetPos);
      setJustPairedTire(targetPos);
      setNotice(
        `${TIRE_LABELS[targetPos]} შენახულია (${formatBleRssi(candidate.rssi)})`
      );
      window.setTimeout(() => {
        setJustPairedTire((curr) => (curr === targetPos ? null : curr));
      }, 2200);
    },
    [pairingTire, stopPairing]
  );

  const handleSaveSettings = (next: TpmsSettings) => {
    const saved = tpmsStorage.saveSettings(next);
    setSettings(saved);
  };

  const handleClearAll = async () => {
    await stopPairing();
    await monitoringSessionRef.current?.stop();
    monitoringSessionRef.current = null;
    await tpmsStorage.clearAll();
    setTires({});
    setJustPairedTire(null);
    setNotice('ყველა სენსორი გასუფთავდა');
    setShowSettingsLink(false);
  };

  const handleRemoveSingleTire = async (pos: TirePosition) => {
    if (pairingTire === pos) {
      await stopPairing();
    }
    tpmsStorage.removeTire(pos);
    setTires((prev) => {
      const next = { ...prev };
      delete next[pos];
      return next;
    });
  };

  const handleCopyMac = async (mac: string) => {
    try {
      await navigator.clipboard.writeText(mac);
      setCopiedMac(true);
      window.setTimeout(() => setCopiedMac(false), 1200);
    } catch {
      // იგნორირება
    }
  };

  const handleCopyHex = async (hexText: string) => {
    try {
      await navigator.clipboard.writeText(hexText);
      setCopiedHex(true);
      window.setTimeout(() => setCopiedHex(false), 1400);
    } catch {
      // იგნორირება
    }
  };

  const handleApplyOta = async () => {
    if (!otaResult?.distZipUrl) return;
    setIsApplyingOta(true);
    setOtaError(null);
    try {
      await downloadAndApplyOtaUpdate(otaResult, setOtaProgress);
      setUpdateModalMode('whats-new');
    } catch (err) {
      setOtaError(
        err instanceof Error ? err.message : 'განახლება ვერ მოხერხდა'
      );
    } finally {
      setIsApplyingOta(false);
    }
  };

  const assignedTireByMac = useMemo(() => {
    const map: Record<string, TirePosition> = {};
    for (const [pos, data] of Object.entries(tires) as Array<
      [TirePosition, TireSensorData | undefined]
    >) {
      if (data?.macAddress) {
        map[data.macAddress] = pos;
      }
    }
    return map;
  }, [tires]);

  const candidateList = useMemo(
    () => Object.values(liveCandidates),
    [liveCandidates]
  );

  const selectedData = tires[selectedTire];
  const selectedHealth = selectedData
    ? evaluateTireHealth(selectedData, settings)
    : null;
  const selectedSpacedHex = selectedData
    ? formatRawHexSpaced(selectedData.rawHex)
    : null;
  const isSelectedPairing = pairingTire === selectedTire;

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-[#0D1117] text-[#E6EDF3]">
      <div className="w-full max-w-md mx-auto overflow-x-hidden px-3.5 pb-6 flex flex-col gap-3.5">
        {/* კომპაქტური ზედა ზოლი: სათაური + პარამეტრები (⚙️) / გასუფთავება / ექსპორტი */}
        <header className="flex items-center justify-between gap-2 pt-3 pb-1.5 border-b border-[#21262D]">
          <h1 className="text-base font-bold tracking-tight text-[#E6EDF3] truncate">
            TPMS BLE სკანერი
          </h1>

          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              aria-label="პარამეტრები"
              title="პარამეტრები"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#8B949E] transition-colors hover:bg-[#161B22] hover:text-[#E6EDF3] cursor-pointer"
            >
              <Settings className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void handleClearAll()}
              aria-label="გასუფთავება"
              title="გასუფთავება"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#8B949E] transition-colors hover:bg-[#161B22] hover:text-[#F85149] cursor-pointer"
            >
              <Trash2 className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={downloadAndroidProjectZip}
              aria-label="ექსპორტი"
              title="ექსპორტი"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[#8B949E] transition-colors hover:bg-[#161B22] hover:text-[#3FB950] cursor-pointer"
            >
              <Download className="h-[18px] w-[18px]" aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* ცენტრალური 2D მანქანა და 4 კომპაქტური საბურავის ბარათი (2x2) */}
        <MobileVehicleView
          tires={tires}
          selectedTire={selectedTire}
          pairingTire={pairingTire}
          justPairedTire={justPairedTire}
          settings={settings}
          onInspectTire={handleInspectTire}
          onLongPressPair={(pos) => void handleLongPressPair(pos)}
        />

        {/* მოკლე სტატუსის შეტყობინება */}
        {notice && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-[#30363D] bg-[#161B22] px-3 py-2 text-xs text-[#C9D1D9]">
            <span className="truncate">{notice}</span>
            <div className="flex items-center gap-2 shrink-0">
              {showSettingsLink && (
                <button
                  type="button"
                  onClick={() => void openAndroidAppSettings()}
                  className="font-medium text-[#58A6FF] whitespace-nowrap cursor-pointer"
                >
                  პარამეტრები
                </button>
              )}
              <button
                type="button"
                onClick={() => setNotice(null)}
                aria-label="დახურვა"
                className="text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* არჩეული / Hover საბურავის კომპაქტური დეტალები ფერადი სტატუსებით */}
        <section
          aria-label="საბურავის დეტალები"
          className={`w-full rounded-2xl border bg-[#161B22] p-3.5 transition-colors ${
            selectedHealth?.overall === 'alert'
              ? 'border-[#F85149]/70'
              : selectedHealth?.overall === 'ok'
                ? 'border-[#238636]/70'
                : 'border-[#30363D]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#21262D]">
            <div className="flex items-baseline gap-2 min-w-0">
              <span className="font-mono text-sm font-bold text-[#E6EDF3]">
                {selectedTire}
              </span>
              <span className="text-xs font-medium text-[#8B949E] truncate">
                {TIRE_LABELS[selectedTire]}
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              {selectedHealth && !isSelectedPairing && (
                <span
                  className={`text-[11px] font-semibold truncate max-w-[140px] ${
                    selectedHealth.overall === 'alert'
                      ? 'text-[#F85149]'
                      : selectedHealth.overall === 'ok'
                        ? 'text-[#3FB950]'
                        : 'text-[#8B949E]'
                  }`}
                >
                  {selectedHealth.overall === 'alert'
                    ? selectedHealth.alertReasons[0]
                    : selectedHealth.overall === 'ok'
                      ? 'ნორმაშია'
                      : selectedSpacedHex
                        ? 'RAW HEX'
                        : 'მონაცემი არ არის'}
                </span>
              )}

              {isSelectedPairing ? (
                <button
                  type="button"
                  onClick={() => void stopPairing()}
                  className="rounded-lg bg-[#DA3633] px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                >
                  გაჩერება
                </button>
              ) : selectedData ? (
                <button
                  type="button"
                  onClick={() => void handleRemoveSingleTire(selectedTire)}
                  aria-label="საბურავის წაშლა"
                  className="text-xs text-[#8B949E] hover:text-[#F85149] cursor-pointer"
                >
                  წაშლა
                </button>
              ) : null}
            </div>
          </div>

          {isSelectedPairing ? (
            <p className="pt-3 text-xs text-[#3FB950] animate-pulse">
              ვეძებ BLE სიგნალებს — აირჩიეთ სენსორი სიიდან...
            </p>
          ) : selectedData && selectedHealth ? (
            <div className="pt-3 space-y-3">
              {/* 4 ძირითადი პარამეტრი (2x2 ბადე მობილურისთვის) */}
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                <div className="min-w-0">
                  <span className="block text-[11px] text-[#8B949E]">წნევა</span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${metricTextColor(
                      selectedHealth.pressureState
                    )}`}
                  >
                    {formatPressure(selectedData.pressurePsi, settings.pressureUnit)}
                  </span>
                </div>

                <div className="min-w-0">
                  <span className="block text-[11px] text-[#8B949E]">ელემენტი</span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${metricTextColor(
                      selectedHealth.batteryState
                    )}`}
                  >
                    {selectedData.batteryPct != null
                      ? `${selectedData.batteryPct}%`
                      : '—'}
                  </span>
                </div>

                <div className="min-w-0">
                  <span className="block text-[11px] text-[#8B949E]">სიგნალი</span>
                  <span
                    className={`font-mono text-sm font-bold tabular-nums ${metricTextColor(
                      selectedHealth.signalState
                    )}`}
                  >
                    {!isValidBleRssi(selectedData.rssi)
                      ? '—'
                      : selectedHealth.isSignalLost
                        ? `ხარვეზი (${formatBleRssi(selectedData.rssi)})`
                        : formatBleRssi(selectedData.rssi)}
                  </span>
                </div>

                <div className="min-w-0">
                  <span className="block text-[11px] text-[#8B949E]">ტემპერატურა</span>
                  <span className="font-mono text-sm font-bold text-[#E6EDF3] tabular-nums">
                    {selectedData.temperatureC != null
                      ? `${selectedData.temperatureC} °C`
                      : '—'}
                  </span>
                </div>
              </div>

              {selectedHealth.alertReasons.length > 1 && (
                <p className="text-[11px] font-medium text-[#F85149]">
                  {selectedHealth.alertReasons.join(' · ')}
                </p>
              )}

              {/* RAW HEX პაკეტი (manufacturerSpecificData) + HEX კოპირება */}
              {selectedSpacedHex && (
                <div className="flex flex-col gap-1.5 w-full min-w-0 rounded-xl border border-[#21262D] bg-[#0D1117] p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-medium text-[#8B949E]">
                      RAW HEX (Manufacturer Data)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyHex(selectedSpacedHex)}
                      className="inline-flex items-center gap-1 rounded border border-[#30363D] bg-[#161B22] px-2 py-0.5 text-[10px] font-medium text-[#58A6FF] transition-colors hover:border-[#58A6FF]/60 whitespace-nowrap cursor-pointer"
                    >
                      {copiedHex ? (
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
                  <div className="w-full min-w-0 font-mono text-[11px] leading-relaxed text-[#C9D1D9] break-all whitespace-pre-wrap">
                    {selectedSpacedHex}
                  </div>
                </div>
              )}

              {/* ნეიტრალური დამხმარე ინფორმაცია: MAC მისამართი და ბოლო განახლების დრო */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#21262D] text-xs">
                <div className="flex items-center gap-1.5 min-w-0 font-mono text-[#C9D1D9]">
                  <span className="break-all">{selectedData.macAddress}</span>
                  <button
                    type="button"
                    onClick={() => void handleCopyMac(selectedData.macAddress)}
                    aria-label="MAC კოპირება"
                    className="shrink-0 text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
                  >
                    {copiedMac ? (
                      <Check className="h-3.5 w-3.5 text-[#3FB950]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
                <span className="font-mono text-[11px] text-[#8B949E] tabular-nums shrink-0">
                  {formatTimestamp(selectedData.lastUpdated)}
                </span>
              </div>
            </div>
          ) : (
            <p className="pt-3 text-xs text-[#8B949E]">
              დასაწყვილებლად დიდხანს დააჭირეთ ბარათს და აირჩიეთ სენსორი Live სიიდან.
            </p>
          )}
        </section>
      </div>

      {/* Live BLE კანდიდატების მოდალი (დიდხანს დაჭერისას) */}
      <PairingCandidatesModal
        tirePosition={pairingTire}
        candidates={candidateList}
        pairingRssiThreshold={settings.pairingRssi}
        pressureUnit={settings.pressureUnit}
        assignedTireByMac={assignedTireByMac}
        scanError={pairingScanError}
        showSettingsLink={showSettingsLink}
        onOpenAppSettings={() => void openAndroidAppSettings()}
        onSelectCandidate={(candidate) => void handleSelectCandidate(candidate)}
        onClose={() => void stopPairing()}
      />

      {/* ერთიანი პარამეტრების მოდალი (⚙️ Settings) */}
      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        initialUpdateResult={otaResult}
        onUpdateFound={(res) => setOtaResult(res)}
        onSave={handleSaveSettings}
        onClose={() => setIsSettingsOpen(false)}
      />

      {/* OTA განახლების მოდალი (იხსნება მხოლოდ ახალი ვერსიის პოვნისას) */}
      <UpdateModal
        isOpen={isUpdateModalOpen}
        mode={updateModalMode}
        currentVersion={otaResult?.currentVersion ?? getCurrentAppVersion()}
        latestVersion={otaResult?.latestVersion ?? getCurrentAppVersion()}
        rawChangelog={otaResult?.changelog}
        distZipSize={otaResult?.distZipSize}
        isUpdating={isApplyingOta}
        progress={otaProgress}
        errorMessage={otaError}
        onUpdate={handleApplyOta}
        onRetry={handleApplyOta}
        onClose={() => {
          if (!isApplyingOta) {
            setIsUpdateModalOpen(false);
          }
        }}
      />
    </div>
  );
}
