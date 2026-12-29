/**
 * ერთიანი პარამეტრების (⚙️ Settings) მოდალი TPMS BLE სკანერისთვის (GitHub Dark სტილი).
 * მომავალში ყველა დამატებითი კონფიგურაცია სწორედ ამ მოდალში განთავსდება.
 */

import { useEffect, useState } from 'react';
import { Settings, X } from 'lucide-react';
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

interface SettingsModalProps {
  isOpen: boolean;
  settings: TpmsSettings;
  onSave: (next: TpmsSettings) => void;
  onClose: () => void;
}

export function SettingsModal({
  isOpen,
  settings,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<TpmsSettings>(settings);

  useEffect(() => {
    if (isOpen) {
      setDraft(settings);
    }
  }, [isOpen, settings]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3.5 backdrop-blur-xs"
      onClick={onClose}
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
        <div className="flex items-center justify-between gap-3 border-b border-[#21262D] px-4 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Settings className="h-4 w-4 shrink-0 text-[#8B949E]" aria-hidden="true" />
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
            aria-label="დახურვა"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#8B949E] transition-colors hover:bg-[#21262D] hover:text-[#E6EDF3] cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* პარამეტრების სექციები */}
        <div className="space-y-4 px-4 py-4">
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
        </div>

        {/* ქვედა ღილაკები */}
        <div className="flex items-center justify-between gap-2 border-t border-[#21262D] px-4 py-3.5">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="text-xs text-[#8B949E] transition-colors hover:text-[#E6EDF3] cursor-pointer"
          >
            საწყისი
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#30363D] bg-[#0D1117] px-3.5 py-2 text-xs font-medium text-[#C9D1D9] transition-colors hover:border-[#484F58] hover:text-[#E6EDF3] cursor-pointer"
            >
              დახურვა
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] cursor-pointer"
            >
              შენახვა
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
