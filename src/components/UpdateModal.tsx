/**
 * OTA განახლების მოდალური ფანჯარა TPMS BLE სკანერისთვის (GitHub Dark სტილი).
 * მხარს უჭერს ორ რეჟიმს:
 *  - `available`: განახლებამდე (ზედა ბეიჯი „ახალი“, „მოგვიანებით“ და „განახლება“ ღილაკები)
 *  - `whats-new`: განახლების შემდეგ „რა განახლდა“ ფანჯარა (ზედა ბეიჯი `vX.Y.Z`)
 */

import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, Download, RefreshCw, X } from 'lucide-react';
import {
  DEFAULT_GEORGIAN_CHANGELOG,
  parseChangelogItems,
} from '../utils/changelogParser';
import { normalizeVersion, type OtaApplyProgress } from '../services/updater';

export type UpdateModalMode = 'available' | 'whats-new';

export interface UpdateModalProps {
  /** ჩანს თუ არა მოდალური ფანჯარა */
  isOpen: boolean;
  /** მოდალის რეჟიმი: განახლებამდე ('available') ან განახლების შემდეგ ('whats-new') */
  mode?: UpdateModalMode;
  /** მიმდინარე ვერსია (მაგ. 1.0.0) */
  currentVersion: string;
  /** ახალი / დაყენებული ვერსია (მაგ. 1.1.0) */
  latestVersion: string;
  /** GitHub რელიზის ტექსტი (ავტომატურად მუშავდება changelogParser.ts-ით) */
  rawChangelog?: string | null;
  /** dist.zip ფაილის ზომა ბაიტებში (არასავალდებულო) */
  distZipSize?: number | null;
  /** მიმდინარეობს თუ არა ჩამოტვირთვა / გააქტიურება */
  isUpdating?: boolean;
  /** ჩამოტვირთვის და დაყენების პროგრესი */
  progress?: OtaApplyProgress | null;
  /** შეცდომის ტექსტი ქართულად (თუ განახლება ვერ მოხერხდა) */
  errorMessage?: string | null;
  /** „განახლება“ ღილაკზე დაჭერის დამმუშავებელი */
  onUpdate?: () => void | Promise<void>;
  /** „ხელახლა ცდა“ ღილაკზე დაჭერის დამმუშავებელი */
  onRetry?: () => void | Promise<void>;
  /** მოდალის დახურვის დამმუშავებელი („მოგვიანებით“ და × ღილაკი) */
  onClose: () => void;
}

function formatVersionLabel(version: string): string {
  const clean = normalizeVersion(version || '0.0.0');
  return `v${clean}`;
}

function formatBytes(bytes: number | null | undefined): string | null {
  if (!bytes || bytes <= 0) return null;
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function UpdateModal({
  isOpen,
  mode = 'available',
  currentVersion,
  latestVersion,
  rawChangelog,
  distZipSize,
  isUpdating = false,
  progress = null,
  errorMessage = null,
  onUpdate,
  onRetry,
  onClose,
}: UpdateModalProps) {
  const [internalError, setInternalError] = useState<string | null>(null);

  // ქართული ცვლილებების სია changelogParser.ts-დან (უსაფრთხო fallback-ით)
  const changelogItems = useMemo(() => {
    try {
      const items = parseChangelogItems(rawChangelog);
      return items.length > 0 ? items : [DEFAULT_GEORGIAN_CHANGELOG];
    } catch {
      return [DEFAULT_GEORGIAN_CHANGELOG];
    }
  }, [rawChangelog]);

  // მოდალის გახსნისას ან ახალი სტატუსისას შიდა შეცდომის გასუფთავება
  useEffect(() => {
    if (isOpen) {
      setInternalError(null);
    }
  }, [isOpen, mode, errorMessage]);

  // Escape ღილაკით დახურვა (როცა ჩამოტვირთვა არ მიმდინარეობს)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isUpdating) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isUpdating, onClose]);

  if (!isOpen) return null;

  const isWhatsNew = mode === 'whats-new';
  const currentLabel = formatVersionLabel(currentVersion);
  const latestLabel = formatVersionLabel(latestVersion);
  const formattedSize = formatBytes(distZipSize);
  const clampedPercent = Math.max(
    0,
    Math.min(100, Math.round(progress?.percent ?? 0))
  );
  const activeError = errorMessage || internalError;

  const handleBackdropClick = () => {
    if (!isUpdating) {
      onClose();
    }
  };

  // უსაფრთხო გამოძახება — შეცდომისას აპი არასდროს ჩამოიშლება
  const runSafely = (handler?: () => void | Promise<void>) => {
    if (!handler || isUpdating) return;
    setInternalError(null);
    try {
      const maybePromise = handler();
      if (maybePromise && typeof maybePromise.catch === 'function') {
        maybePromise.catch((err: unknown) => {
          setInternalError(
            err instanceof Error && err.message
              ? err.message
              : 'განახლების დაწყება ვერ მოხერხდა. შეამოწმეთ ინტერნეტ კავშირი და სცადეთ ხელახლა.'
          );
        });
      }
    } catch (err: unknown) {
      setInternalError(
        err instanceof Error && err.message
          ? err.message
          : 'განახლების დაწყება ვერ მოხერხდა. სცადეთ ხელახლა.'
      );
    }
  };

  const handleUpdateClick = () => runSafely(onUpdate);
  const handleRetryClick = () => runSafely(onRetry ?? onUpdate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={handleBackdropClick}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tpms-update-modal-title"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[460px] rounded-xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3] shadow-2xl"
      >
        {/* ზედა ზოლი: ბეიჯი („ახალი“ ან vX.Y.Z) და დახურვის × ღილაკი */}
        <div className="flex items-start justify-between gap-4 border-b border-[#21262D] px-5 pt-5 pb-4">
          <div className="space-y-2 min-w-0">
            <span
              className={`inline-block rounded-md border px-2 py-0.5 text-xs font-semibold font-mono ${
                isWhatsNew
                  ? 'border-[#58A6FF]/50 bg-[#58A6FF]/15 text-[#58A6FF]'
                  : 'border-[#238636]/70 bg-[#238636]/20 text-[#3FB950]'
              }`}
            >
              {isWhatsNew ? latestLabel : 'ახალი'}
            </span>

            <h2
              id="tpms-update-modal-title"
              className="text-lg font-bold tracking-tight text-[#E6EDF3]"
            >
              {isWhatsNew ? 'რა განახლდა' : 'ხელმისაწვდომია ახალი განახლება'}
            </h2>

            {/* ვერსიის შედარება: vX.Y.Z → vX.Y.W */}
            <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs tabular-nums">
              <span className="text-[#8B949E]">{currentLabel}</span>
              <span className="text-[#58A6FF]" aria-hidden="true">
                →
              </span>
              <span className="font-semibold text-[#3FB950]">{latestLabel}</span>
              {formattedSize && !isWhatsNew && (
                <>
                  <span className="text-[#484F58]" aria-hidden="true">
                    ·
                  </span>
                  <span className="text-[#8B949E]">
                    dist.zip ({formattedSize})
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isUpdating}
            aria-label="ფანჯრის დახურვა"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-transparent text-[#8B949E] transition-colors hover:border-[#30363D] hover:bg-[#21262D] hover:text-[#E6EDF3] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#58A6FF] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* ძირითადი შიგთავსი */}
        <div className="space-y-4 px-5 py-4">
          {/* ცვლილებები და გაუმჯობესებები */}
          <div className="rounded-lg border border-[#21262D] bg-[#0D1117] p-4">
            <h3 className="text-xs font-semibold text-[#C9D1D9]">
              ცვლილებები და გაუმჯობესებები
            </h3>
            <ul className="mt-2.5 max-h-48 space-y-2 overflow-y-auto pr-1 text-xs leading-relaxed text-[#8B949E]">
              {changelogItems.map((item, idx) => (
                <li key={`${idx}-${item}`} className="flex items-start gap-2">
                  <span
                    className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#58A6FF]"
                    aria-hidden="true"
                  />
                  <span className="text-[#E6EDF3]">{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* dist.zip ჩამოტვირთვის პროგრესის ინდიკატორი */}
          {(isUpdating || progress) && !activeError && (
            <div
              className="space-y-2 rounded-lg border border-[#21262D] bg-[#0D1117] p-3.5"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[#C9D1D9] truncate">
                  {progress?.message || 'მიმდინარეობს dist.zip-ის ჩამოტვირთვა...'}
                </span>
                <span className="font-mono font-semibold text-[#3FB950] tabular-nums shrink-0">
                  {clampedPercent}%
                </span>
              </div>
              <div
                className="h-2 w-full overflow-hidden rounded-full bg-[#21262D]"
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

          {/* შეცდომის უსაფრთხო ჩვენება და ხელახლა ცდის ღილაკი */}
          {activeError && (
            <div
              role="alert"
              className="rounded-lg border border-[#F85149]/50 bg-[#F85149]/10 p-3.5 text-xs"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#F85149]"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-medium text-[#E6EDF3]">
                    განახლების ჩატვირთვა ვერ მოხერხდა
                  </p>
                  <p className="w-full break-all whitespace-pre-wrap overflow-hidden leading-relaxed text-[#C9D1D9]">
                    {activeError}
                  </p>
                  <p className="text-[11px] text-[#8B949E]">
                    აპლიკაცია აგრძელებს მუშაობას მიმდინარე ვერსიაზე ({currentLabel}).
                    შეგიძლიათ სცადოთ ხელახლა ან გადადოთ მოგვიანებით.
                  </p>
                  {!isWhatsNew && (onRetry || onUpdate) && (
                    <button
                      type="button"
                      onClick={handleRetryClick}
                      disabled={isUpdating}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#F85149]/60 bg-[#0D1117] px-3 py-1.5 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#F85149] hover:bg-[#21262D] disabled:opacity-40 cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                      ხელახლა ცდა
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* ქვედა მოქმედების ღილაკები */}
        <div className="flex items-center justify-end gap-2.5 border-t border-[#21262D] px-5 py-4">
          {isWhatsNew ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] whitespace-nowrap cursor-pointer"
            >
              გასაგებია
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={isUpdating}
                className="inline-flex items-center justify-center rounded-lg border border-[#30363D] bg-[#0D1117] px-4 py-2 text-xs font-medium text-[#C9D1D9] transition-colors hover:border-[#484F58] hover:text-[#E6EDF3] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                მოგვიანებით
              </button>

              <button
                type="button"
                onClick={activeError ? handleRetryClick : handleUpdateClick}
                disabled={isUpdating || (!onUpdate && !onRetry)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isUpdating ? (
                  <>
                    <RefreshCw
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                    იტვირთება...
                  </>
                ) : activeError ? (
                  <>
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    ხელახლა ცდა
                  </>
                ) : (
                  <>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    განახლება
                  </>
                )}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
