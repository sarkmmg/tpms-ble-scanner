/**
 * ერთიანი პარამეტრების (⚙️ Settings) მოდალი TPMS BLE სკანერისთვის (GitHub Dark სტილი).
 * შეიცავს:
 *  - წნევის ერთეულის არჩევას (PSI / BAR)
 *  - მინიმალური წნევის გაფრთხილების ზღვარს (საწყისი 28 PSI / 1.93 BAR)
 *  - დაწყვილების RSSI ზღვარს (-45..-40 dBm, საწყისი -42 dBm)
 *  - მონიტორინგის RSSI ზღვარს (-95 dBm)
 *  - აპლიკაციის განახლების სექციას (მიმდინარე ვერსია, GitHub Releases შემოწმება,
 *    OTA dist.zip / APK ჩამოტვირთვა და დაყენება, პროგრესის ინდიკატორი და ქართული Release Notes).
 */

import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  RefreshCw,
  Settings,
  X,
} from 'lucide-react';
import type { PressureUnit, TpmsSettings } from '../types/tpms';
import { psiToBar } from '../lib/tpmsProtocol';
import {
  DEFAULT_TPMS_SETTINGS,
  MIN_PRESSURE_LIMIT_MAX_PSI,
  MIN_PRESSURE_LIMIT_MIN_PSI,
} from '../lib/tpmsStorage';
import {
  MONITORING_RSSI_MAX,
  MONITORING_RSSI_MIN,
  PAIRING_RSSI_MAX,
  PAIRING_RSSI_MIN,
} from '../services/bleScanner';
import {
  checkForOtaUpdate,
  downloadAndApplyOtaUpdate,
  downloadAndInstallApk,
  getCurrentAppVersion,
  normalizeVersion,
  type OtaApplyProgress,
  type OtaUpdateCheckResult,
} from '../services/updater';
import { DEFAULT_GEORGIAN_CHANGELOG } from '../utils/changelogParser';

interface SettingsModalProps {
  isOpen: boolean;
  settings: TpmsSettings;
  initialUpdateResult?: OtaUpdateCheckResult | null;
  onUpdateFound?: (result: OtaUpdateCheckResult) => void;
  onSave: (next: TpmsSettings) => void;
  onClose: () => void;
}

function formatBytes(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function SettingsModal({
  isOpen,
  settings,
  initialUpdateResult = null,
  onUpdateFound,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<TpmsSettings>(settings);

  // აპლიკაციის განახლების მდგომარეობა
  const [currentVersion, setCurrentVersion] = useState<string>(() =>
    getCurrentAppVersion()
  );
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateResult, setUpdateResult] = useState<OtaUpdateCheckResult | null>(
    initialUpdateResult
  );
  const [isInstallingUpdate, setIsInstallingUpdate] = useState(false);
  const [updateProgress, setUpdateProgress] = useState<OtaApplyProgress | null>(
    null
  );
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [updateDoneMessage, setUpdateDoneMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
      setCurrentVersion(getCurrentAppVersion());
      if (initialUpdateResult && !updateResult) {
        setUpdateResult(initialUpdateResult);
      }
      setUpdateError(null);
    }
  }, [isOpen, settings, initialUpdateResult, updateResult]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isInstallingUpdate) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isInstallingUpdate, onClose]);

  if (!isOpen) return null;

  const minPressureBar = psiToBar(draft.minPressurePsi);
  const formattedMinPressure =
    draft.pressureUnit === 'BAR'
      ? `${minPressureBar.toFixed(2)} BAR (${draft.minPressurePsi.toFixed(1)} PSI)`
      : `${draft.minPressurePsi.toFixed(1)} PSI (${minPressureBar.toFixed(2)} BAR)`;

  const handleUnitChange = (unit: PressureUnit) => {
    setDraft((prev) => ({ ...prev, pressureUnit: unit }));
  };

  const handleSave = () => {
    onSave(draft);
    onClose();
  };

  const handleResetDefaults = () => {
    setDraft({ ...DEFAULT_TPMS_SETTINGS });
  };

  const handleCheckUpdate = async () => {
    if (isCheckingUpdate || isInstallingUpdate) return;
    setIsCheckingUpdate(true);
    setUpdateError(null);
    setUpdateDoneMessage(null);
    setUpdateProgress(null);

    try {
      const result = await checkForOtaUpdate();
      setUpdateResult(result);
      setCurrentVersion(result.currentVersion);
      if (result.hasUpdate) {
        onUpdateFound?.(result);
      }
    } catch (err) {
      setUpdateError(
        err instanceof Error && err.message
          ? err.message
          : 'განახლების შემოწმება ვერ მოხერხდა. შეამოწმეთ ინტერნეტ კავშირი.'
      );
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleInstallUpdate = async (forceApk = false) => {
    if (!updateResult?.hasUpdate || isInstallingUpdate) return;
    setIsInstallingUpdate(true);
    setUpdateError(null);
    setUpdateDoneMessage(null);

    const shouldUseApk =
      forceApk || updateResult.requiresNativeApk || !updateResult.distZipUrl;

    try {
      if (shouldUseApk) {
        await downloadAndInstallApk(updateResult, setUpdateProgress);
        setUpdateDoneMessage(
          'APK ფაილის ჩამოტვირთვა დაიწყო — დასრულებისას დაადასტურეთ ინსტალაცია.'
        );
      } else {
        const applied = await downloadAndApplyOtaUpdate(
          updateResult,
          setUpdateProgress
        );
        setCurrentVersion(applied.appliedVersion);
        setUpdateDoneMessage(applied.message);
      }
    } catch (err) {
      setUpdateError(
        err instanceof Error && err.message
          ? err.message
          : 'განახლების დაყენება ვერ მოხერხდა.'
      );
    } finally {
      setIsInstallingUpdate(false);
    }
  };

  const clampedPercent = Math.max(
    0,
    Math.min(100, Math.round(updateProgress?.percent ?? 0))
  );
  const canInstallOta = Boolean(
    updateResult?.hasUpdate &&
      updateResult.distZipUrl &&
      !updateResult.requiresNativeApk
  );
  const canInstallApk = Boolean(updateResult?.hasUpdate && updateResult.apkUrl);
  const canInstallPrimary = canInstallOta || canInstallApk;
  const activeArtifactSize = formatBytes(
    canInstallOta ? updateResult?.distZipSize : updateResult?.apkSize
  );
  const releaseNotes =
    updateResult?.changelogItems && updateResult.changelogItems.length > 0
      ? updateResult.changelogItems
      : [DEFAULT_GEORGIAN_CHANGELOG];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3.5 backdrop-blur-xs"
      onClick={() => {
        if (!isInstallingUpdate) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpms-settings-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] max-h-[90vh] overflow-y-auto overflow-x-hidden rounded-2xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3] shadow-2xl"
      >
        {/* ზედა ზოლი */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-[#21262D] bg-[#161B22] px-4 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Settings
              className="h-4 w-4 shrink-0 text-[#8B949E]"
              aria-hidden="true"
            />
            <h2
              id="tpms-settings-modal-title"
              className="text-base font-bold tracking-tight text-[#E6EDF3] truncate"
            >
              პარამეტრები
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isInstallingUpdate}
            aria-label="დახურვა"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8B949E] transition-colors hover:bg-[#21262D] hover:text-[#E6EDF3] disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* პარამეტრების სექციები */}
        <div className="space-y-3.5 px-4 py-4">
          {/* 1. წნევის ერთეული (PSI / BAR) */}
          <div className="rounded-xl border border-[#21262D] bg-[#0D1117] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E6EDF3]">
                წნევის ერთეული
              </span>
              <span className="font-mono text-xs text-[#8B949E]">
                {draft.pressureUnit}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(['PSI', 'BAR'] as PressureUnit[]).map((unit) => {
                const active = draft.pressureUnit === unit;
                return (
                  <button
                    key={unit}
                    type="button"
                    onClick={() => handleUnitChange(unit)}
                    aria-pressed={active}
                    className={`rounded-lg border px-3 py-2 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[#3FB950] bg-[#3FB950]/15 text-[#3FB950]'
                        : 'border-[#30363D] bg-[#161B22] text-[#8B949E] hover:text-[#E6EDF3]'
                    }`}
                  >
                    {unit}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 2. მინიმალური წნევის გაფრთხილების ზღვარი */}
          <div className="rounded-xl border border-[#21262D] bg-[#0D1117] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="settings-min-pressure"
                className="font-medium text-[#E6EDF3]"
              >
                მინ. წნევის გაფრთხილება
              </label>
              <span className="font-mono font-semibold text-[#F85149] tabular-nums shrink-0">
                {formattedMinPressure}
              </span>
            </div>

            <input
              id="settings-min-pressure"
              type="range"
              min={MIN_PRESSURE_LIMIT_MIN_PSI}
              max={MIN_PRESSURE_LIMIT_MAX_PSI}
              step={0.5}
              value={draft.minPressurePsi}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  minPressurePsi: Number(e.target.value),
                }))
              }
              className="tpms-slider w-full"
            />

            <p className="text-[11px] leading-relaxed text-[#8B949E]">
              ამ ზღვარზე დაბალი წნევა საბურავის ბარათსა და დეტალებში წითლად გამოჩნდება.
            </p>
          </div>

          {/* 3. დაწყვილების RSSI ზღვარი (-45..-40 dBm) */}
          <div className="rounded-xl border border-[#21262D] bg-[#0D1117] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="settings-pairing-rssi"
                className="font-medium text-[#E6EDF3]"
              >
                დაწყვილების RSSI (2–5 სმ)
              </label>
              <span className="font-mono font-semibold text-[#3FB950] tabular-nums shrink-0">
                {draft.pairingRssi} dBm
              </span>
            </div>

            <input
              id="settings-pairing-rssi"
              type="range"
              min={PAIRING_RSSI_MIN}
              max={PAIRING_RSSI_MAX}
              step={1}
              value={draft.pairingRssi}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  pairingRssi: Number(e.target.value),
                }))
              }
              className="tpms-slider w-full"
            />

            <div className="flex items-center justify-between font-mono text-[11px] text-[#8B949E]">
              <span>{PAIRING_RSSI_MIN} dBm</span>
              <span>საწყისი: {DEFAULT_TPMS_SETTINGS.pairingRssi} dBm</span>
              <span>{PAIRING_RSSI_MAX} dBm</span>
            </div>
          </div>

          {/* 4. მონიტორინგის RSSI ზღვარი (-95 dBm) */}
          <div className="rounded-xl border border-[#21262D] bg-[#0D1117] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <label
                htmlFor="settings-monitoring-rssi"
                className="font-medium text-[#E6EDF3]"
              >
                მონიტორინგის RSSI ზღვარი
              </label>
              <span className="font-mono font-semibold text-[#58A6FF] tabular-nums shrink-0">
                {draft.monitoringRssi} dBm
              </span>
            </div>

            <input
              id="settings-monitoring-rssi"
              type="range"
              min={MONITORING_RSSI_MIN}
              max={MONITORING_RSSI_MAX}
              step={1}
              value={draft.monitoringRssi}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  monitoringRssi: Number(e.target.value),
                }))
              }
              className="tpms-slider tpms-slider-blue w-full"
            />

            <div className="flex items-center justify-between font-mono text-[11px] text-[#8B949E]">
              <span>{MONITORING_RSSI_MIN} dBm</span>
              <span>საწყისი: {DEFAULT_TPMS_SETTINGS.monitoringRssi} dBm</span>
              <span>{MONITORING_RSSI_MAX} dBm</span>
            </div>
          </div>

          {/* 5. აპლიკაციის განახლების სექცია (GitHub Releases + OTA / APK) */}
          <div className="rounded-xl border border-[#21262D] bg-[#0D1117] p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#E6EDF3]">
                აპლიკაციის განახლება
              </span>
              <span className="font-mono text-xs text-[#8B949E] tabular-nums">
                v{normalizeVersion(currentVersion)}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleCheckUpdate()}
              disabled={isCheckingUpdate || isInstallingUpdate}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#30363D] bg-[#161B22] px-3 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#484F58] hover:bg-[#21262D] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {isCheckingUpdate ? 'მოწმდება...' : 'განახლების შემოწმება'}
            </button>

            {/* სტატუსი: უახლესი ვერსია */}
            {updateResult && !updateResult.hasUpdate && !updateError && (
              <div className="flex items-center gap-2 rounded-lg border border-[#238636]/50 bg-[#238636]/10 px-3 py-2 text-xs text-[#3FB950]">
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>თქვენ გაქვთ უახლესი ვერსია</span>
              </div>
            )}

            {/* სტატუსი: ხელმისაწვდომია ახალი ვერსია */}
            {updateResult && updateResult.hasUpdate && (
              <div className="space-y-2.5 rounded-lg border border-[#30363D] bg-[#161B22] p-3 overflow-hidden">
                {/* ვერსიის ზოლი: flex-wrap + whitespace-nowrap shrink-0 (გადაფარვის გარეშე) */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono tabular-nums text-[#8B949E] whitespace-nowrap shrink-0">
                    v{normalizeVersion(updateResult.currentVersion)}
                  </span>
                  <span
                    className="font-mono text-[#58A6FF] whitespace-nowrap shrink-0"
                    aria-hidden="true"
                  >
                    →
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#3FB950] whitespace-nowrap shrink-0">
                    v{normalizeVersion(updateResult.latestVersion)}
                  </span>
                  <span className="rounded border border-[#30363D] bg-[#0D1117] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#58A6FF] whitespace-nowrap shrink-0">
                    {canInstallOta ? 'OTA' : 'APK'}
                  </span>
                  {activeArtifactSize && (
                    <span className="font-mono tabular-nums text-[11px] text-[#8B949E] whitespace-nowrap shrink-0">
                      {activeArtifactSize}
                    </span>
                  )}
                </div>

                {/* ქართული Release Notes */}
                <div className="rounded-lg border border-[#21262D] bg-[#0D1117] p-2.5">
                  <p className="text-[11px] font-medium text-[#C9D1D9]">
                    ცვლილებები და გაუმჯობესებები
                  </p>
                  <ul className="mt-1.5 max-h-28 space-y-1 overflow-y-auto text-[11px] leading-relaxed text-[#8B949E]">
                    {releaseNotes.map((item, idx) => (
                      <li key={`${idx}-${item}`} className="flex items-start gap-1.5">
                        <span
                          className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#58A6FF]"
                          aria-hidden="true"
                        />
                        <span className="text-[#E6EDF3] break-words">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* პროგრესის ინდიკატორი */}
                {(isInstallingUpdate || updateProgress) && !updateError && (
                  <div className="space-y-1.5" role="status" aria-live="polite">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-[#C9D1D9] truncate">
                        {updateProgress?.message || 'მიმდინარეობს ჩამოტვირთვა...'}
                      </span>
                      <span className="font-mono font-semibold text-[#3FB950] tabular-nums shrink-0">
                        {clampedPercent}%
                      </span>
                    </div>
                    <div
                      className="h-1.5 w-full overflow-hidden rounded-full bg-[#21262D]"
                      role="progressbar"
                      aria-valuenow={clampedPercent}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <div
                        className="h-full rounded-full bg-[#3FB950] transition-[width] duration-200 ease-out"
                        style={{ width: `${clampedPercent}%` }}
                      />
                    </div>
                  </div>
                )}

                {updateDoneMessage && !updateError && (
                  <p className="text-[11px] font-medium text-[#3FB950] break-words">
                    {updateDoneMessage}
                  </p>
                )}

                {/* გადმოწერა და დაყენება ღილაკი + სრულფასოვანი დაჭერადი APK <a> ბმული */}
                {canInstallPrimary ? (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => void handleInstallUpdate(false)}
                      disabled={isInstallingUpdate}
                      className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#238636] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    >
                      {isInstallingUpdate ? (
                        <>
                          <RefreshCw
                            className="h-3.5 w-3.5 animate-spin"
                            aria-hidden="true"
                          />
                          იტვირთება...
                        </>
                      ) : (
                        <>
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          გადმოწერა და დაყენება
                        </>
                      )}
                    </button>

                    {canInstallOta &&
                      canInstallApk &&
                      updateResult.apkUrl &&
                      !isInstallingUpdate && (
                        <a
                          href={updateResult.apkUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          download={updateResult.apkFileName ?? undefined}
                          onClick={(e) => {
                            e.preventDefault();
                            void handleInstallUpdate(true);
                          }}
                          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 text-xs font-medium text-[#58A6FF] transition-colors hover:border-[#58A6FF]/60 hover:bg-[#161B22]"
                        >
                          <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span className="truncate">
                            ან ჩამოტვირთეთ APK ფაილი
                          </span>
                        </a>
                      )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#F85149] break-words">
                    რელიზში ჩამოსატვირთი dist.zip ან APK ფაილი ვერ მოიძებნა.
                  </p>
                )}
              </div>
            )}

            {/* შეცდომის შეტყობინება — სრული ჩამოშლა ეკრანის სიგანეში (ჩამოჭრის გარეშე) */}
            {updateError && (
              <div
                role="alert"
                className="flex w-full items-start gap-2 overflow-hidden rounded-lg border border-[#F85149]/50 bg-[#F85149]/10 px-3 py-2.5 text-xs text-[#F85149]"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 w-full break-all whitespace-pre-wrap overflow-hidden leading-relaxed">
                  {updateError}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* ქვედა ღილაკები */}
        <div className="sticky bottom-0 flex items-center justify-between gap-2 border-t border-[#21262D] bg-[#161B22] px-4 py-3.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            disabled={isInstallingUpdate}
            className="text-xs text-[#8B949E] transition-colors hover:text-[#E6EDF3] disabled:opacity-40 cursor-pointer"
          >
            საწყისი
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isInstallingUpdate}
              className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3.5 py-2 text-xs font-medium text-[#C9D1D9] transition-colors hover:border-[#484F58] hover:text-[#E6EDF3] disabled:opacity-40 cursor-pointer"
            >
              დახურვა
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={isInstallingUpdate}
              className="rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:opacity-40 cursor-pointer"
            >
              შენახვა
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
