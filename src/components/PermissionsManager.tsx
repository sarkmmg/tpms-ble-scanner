/**
 * ერთიანი Android ნებართვების მენეჯერის ინტერფეისი TPMS BLE სკანერისთვის.
 * გამოიყენება ორ ადგილას:
 *  1) `variant="first-launch"` — პირველი გაშვების მოდალური ფანჯარა
 *  2) `variant="settings"` — „პარამეტრები → ნებართვები“ განყოფილება
 */

import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  checkPermissions,
  openAndroidAppSettings,
  requestAllMissingPermissions,
  requestPermissionGroup,
  resetWebPreviewPermissions,
  setPreviewAndroidSdk,
  type PermissionGroupId,
  type PermissionItemState,
  type PermissionStatus,
  type PermissionsSnapshot,
} from '../services/permissions';

export interface PermissionsManagerProps {
  /** ჩვენების რეჟიმი: პირველი გაშვების ფანჯარა ან პარამეტრების განყოფილება */
  variant: 'first-launch' | 'settings';
  /** პირველი გაშვების ფანჯრის დახურვის / გაგრძელების დამმუშავებელი */
  onClose?: () => void;
}

const STATUS_META: Record<
  PermissionStatus,
  { emoji: string; label: string; textClass: string; borderClass: string }
> = {
  granted: {
    emoji: '🟢',
    label: 'ჩართულია',
    textClass: 'text-[#3FB950]',
    borderClass: 'border-[#238636]/60',
  },
  prompt: {
    emoji: '🟡',
    label: 'გასააქტიურებელია',
    textClass: 'text-[#D29922]',
    borderClass: 'border-[#D29922]/50',
  },
  permanently_denied: {
    emoji: '🔴',
    label: 'გამორთულია პარამეტრებში',
    textClass: 'text-[#F85149]',
    borderClass: 'border-[#F85149]/50',
  },
};

export function PermissionsManager({
  variant,
  onClose,
}: PermissionsManagerProps) {
  const [snapshot, setSnapshot] = useState<PermissionsSnapshot | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeRequestGroup, setActiveRequestGroup] =
    useState<PermissionGroupId | null>(null);
  const [isBatchRequesting, setIsBatchRequesting] = useState(false);
  const [feedbackMessage, setFeedbackMessage] = useState<string | null>(null);
  const [feedbackTone, setFeedbackTone] = useState<'info' | 'warning' | 'success'>('info');

  const refreshPermissions = useCallback(async () => {
    setIsLoading(true);
    try {
      const next = await checkPermissions();
      setSnapshot(next);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // ყოველთვის კითხულობს რეალურ სტატუსს გახსნისას და პარამეტრებიდან დაბრუნებისას
  useEffect(() => {
    void refreshPermissions();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void refreshPermissions();
      }
    };

    window.addEventListener('focus', handleResume);
    document.addEventListener('visibilitychange', handleResume);
    return () => {
      window.removeEventListener('focus', handleResume);
      document.removeEventListener('visibilitychange', handleResume);
    };
  }, [refreshPermissions]);

  const handleRequestSingle = async (
    item: PermissionItemState,
    simulateResult?: PermissionStatus
  ) => {
    if (activeRequestGroup || isBatchRequesting) return;

    setActiveRequestGroup(item.id);
    setFeedbackMessage(null);

    try {
      const updated = await requestPermissionGroup(item.id, {
        simulateResult,
      });
      setSnapshot(updated);

      const updatedItem = updated.items.find((i) => i.id === item.id);
      if (updatedItem?.status === 'granted') {
        setFeedbackTone('success');
        setFeedbackMessage(`„${item.title}“ წარმატებით ჩაირთო.`);
      } else if (updatedItem?.status === 'permanently_denied') {
        setFeedbackTone('warning');
        setFeedbackMessage(item.deniedHint);
      } else {
        setFeedbackTone('warning');
        setFeedbackMessage(
          `„${item.title}“ უარყოფილია. აპლიკაცია აგრძელებს მუშაობას — შეგიძლიათ ჩართოთ ხელახლა ან გახსნათ პარამეტრები.`
        );
      }
    } finally {
      setActiveRequestGroup(null);
    }
  };

  const handleRequestAllMissing = async () => {
    if (activeRequestGroup || isBatchRequesting) return;

    setIsBatchRequesting(true);
    setFeedbackMessage(null);

    try {
      const result = await requestAllMissingPermissions((stepGroup) => {
        setActiveRequestGroup(stepGroup);
      });
      setSnapshot(result.snapshot);

      if (result.hasPermanentlyDenied) {
        setFeedbackTone('warning');
        setFeedbackMessage(
          'ზოგიერთი ნებართვა გამორთულია პარამეტრებში. გასააქტიურებლად დააჭირეთ „პარამეტრების გახსნა“-ს.'
        );
      } else if (result.requestedCount === 0) {
        setFeedbackTone('success');
        setFeedbackMessage('ყველა საჭირო ნებართვა უკვე გააქტიურებულია.');
      } else {
        const allGranted = result.snapshot.items.every(
          (item) => item.status === 'granted'
        );
        setFeedbackTone(allGranted ? 'success' : 'warning');
        setFeedbackMessage(
          allGranted
            ? 'ყველა საჭირო ნებართვა წარმატებით ჩაირთო.'
            : 'ნაწილი ნებართვებისა ჯერ არ არის ჩართული — შეგიძლიათ სცადოთ ხელახლა ან გახსნათ პარამეტრები.'
        );
      }
    } finally {
      setActiveRequestGroup(null);
      setIsBatchRequesting(false);
    }
  };

  const handleOpenSettings = async () => {
    const res = await openAndroidAppSettings();
    setFeedbackTone('info');
    setFeedbackMessage(res.message);
  };

  const handlePreviewSdkChange = async (sdkInt: number) => {
    setPreviewAndroidSdk(sdkInt);
    setFeedbackMessage(null);
    await refreshPermissions();
  };

  const handleResetPreview = async () => {
    resetWebPreviewPermissions();
    setFeedbackMessage('სატესტო ნებართვები განულდა.');
    setFeedbackTone('info');
    await refreshPermissions();
  };

  const items = snapshot?.items ?? [];
  const promptableCount = items.filter((i) => i.status === 'prompt').length;
  const deniedCount = items.filter(
    (i) => i.status === 'permanently_denied'
  ).length;
  const allGranted =
    items.length > 0 && items.every((i) => i.status === 'granted');
  const isBusy = isBatchRequesting || activeRequestGroup !== null;

  const content = (
    <div
      className={
        variant === 'first-launch'
          ? 'w-full max-w-[560px] rounded-xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3] shadow-2xl'
          : 'rounded-xl border border-[#30363D] bg-[#161B22] text-[#E6EDF3]'
      }
    >
      {/* სათაური */}
      <div className="flex items-start justify-between gap-4 border-b border-[#21262D] px-5 py-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className="h-4 w-4 shrink-0 text-[#58A6FF]"
              aria-hidden="true"
            />
            <h2 className="text-base font-semibold text-[#E6EDF3]">
              {variant === 'first-launch'
                ? 'TPMS BLE სკანერის ნებართვები'
                : 'პარამეტრები → ნებართვები'}
            </h2>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-[#8B949E]">
            აპლიკაცია ითხოვს მხოლოდ TPMS BLE სენსორების სკანირებისა და განახლებისთვის რეალურად საჭირო ნებართვებს (კამერის, მიკროფონისა და ფონური GPS-ის გარეშე).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void refreshPermissions()}
            disabled={isLoading || isBusy}
            aria-label="ნებართვების სტატუსის განახლება"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#30363D] bg-[#0D1117] text-[#8B949E] transition-colors hover:border-[#58A6FF] hover:text-[#E6EDF3] disabled:opacity-40 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>

          {variant === 'first-launch' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="ფანჯრის დახურვა"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-transparent text-[#8B949E] transition-colors hover:border-[#30363D] hover:bg-[#21262D] hover:text-[#E6EDF3] cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* ძირითადი ნაწილი */}
      <div className="space-y-4 p-5">
        {/* ვებ-ბრაუზერში Android 11 / 12 / 13-15 სპლიტის გადამრთველი */}
        {snapshot && !snapshot.isNative && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#21262D] bg-[#0D1117] px-3.5 py-2.5 text-xs">
            <span className="text-[#8B949E]">
              Android API სპლიტის ნახვა:
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {[
                { sdk: 30, label: 'Android 11 (API 30)' },
                { sdk: 31, label: 'Android 12 (API 31)' },
                { sdk: 34, label: 'Android 13–15 (API 34)' },
              ].map((opt) => (
                <button
                  key={opt.sdk}
                  type="button"
                  onClick={() => void handlePreviewSdkChange(opt.sdk)}
                  className={`rounded-md px-2.5 py-1 font-mono text-[11px] transition-colors whitespace-nowrap cursor-pointer ${
                    snapshot.sdkInt === opt.sdk
                      ? 'bg-[#21262D] text-[#E6EDF3] font-semibold'
                      : 'text-[#8B949E] hover:text-[#E6EDF3]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
              <button
                type="button"
                onClick={() => void handleResetPreview()}
                title="სატესტო სტატუსების განულება"
                className="ml-1 inline-flex items-center gap-1 text-[11px] text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                განულება
              </button>
            </div>
          </div>
        )}

        {/* ერთიანი ღილაკი: ყველა საჭირო ნებართვის თანმიმდევრული მოთხოვნა */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void handleRequestAllMissing()}
            disabled={isBusy || promptableCount === 0}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap cursor-pointer"
          >
            {isBatchRequesting ? (
              <>
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                მიმდინარეობს თანმიმდევრული მოთხოვნა...
              </>
            ) : allGranted ? (
              'ყველა საჭირო ნებართვა ჩართულია'
            ) : (
              'ყველა საჭირო ნებართვის მოთხოვნა'
            )}
          </button>

          {deniedCount > 0 && (
            <button
              type="button"
              onClick={() => void handleOpenSettings()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F85149]/60 bg-[#0D1117] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#F85149] hover:bg-[#21262D] whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="h-3.5 w-3.5 text-[#F85149]" aria-hidden="true" />
              პარამეტრების გახსნა
            </button>
          )}
        </div>

        {/* ნებართვების სია: თითოეულს აქვს მოკლე ქართული ახსნა OS ფანჯრამდე */}
        <div className="space-y-3">
          {items.map((item) => {
            const meta = STATUS_META[item.status];
            const isRequestingThis = activeRequestGroup === item.id;

            return (
              <div
                key={item.id}
                className={`rounded-lg border bg-[#0D1117] p-4 transition-colors ${meta.borderClass}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <h3 className="text-sm font-semibold text-[#E6EDF3]">
                        {item.title}
                      </h3>
                      <span
                        className={`text-xs font-medium whitespace-nowrap ${meta.textClass}`}
                      >
                        {meta.emoji} {meta.label}
                      </span>
                    </div>

                    {/* მოკლე ქართული ახსნა OS ფანჯრის გამოჩენამდე */}
                    <p className="text-xs leading-relaxed text-[#C9D1D9]">
                      {item.rationale}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-[11px] font-mono text-[#8B949E]">
                      <span>{item.apiNote}</span>
                      <span aria-hidden="true">·</span>
                      <span className="break-all">
                        {item.androidPermissions.join(', ')}
                      </span>
                    </div>
                  </div>

                  {/* სტატუსზე დამოკიდებული მოქმედების ღილაკი */}
                  <div className="flex flex-col items-end gap-1.5 shrink-0">
                    {item.status === 'prompt' && (
                      <button
                        type="button"
                        onClick={() => void handleRequestSingle(item)}
                        disabled={isBusy}
                        className="rounded-lg bg-[#238636] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:opacity-45 whitespace-nowrap cursor-pointer"
                      >
                        {isRequestingThis ? 'მოთხოვნა...' : 'ჩართვა'}
                      </button>
                    )}

                    {item.status === 'permanently_denied' && (
                      <button
                        type="button"
                        onClick={() => void handleOpenSettings()}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#F85149]/60 bg-[#161B22] px-3.5 py-2 text-xs font-semibold text-[#E6EDF3] transition-colors hover:border-[#F85149] hover:bg-[#21262D] whitespace-nowrap cursor-pointer"
                      >
                        <ExternalLink className="h-3.5 w-3.5 text-[#F85149]" aria-hidden="true" />
                        პარამეტრების გახსნა
                      </button>
                    )}

                    {/* ვებ-პრევიუში მუდმივი უარყოფის ტესტირების საშუალება */}
                    {snapshot && !snapshot.isNative && item.status === 'prompt' && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleRequestSingle(item, 'permanently_denied')
                        }
                        disabled={isBusy}
                        className="text-[11px] text-[#8B949E] hover:text-[#F85149] cursor-pointer"
                      >
                        უარყოფის ტესტი
                      </button>
                    )}
                  </div>
                </div>

                {/* მუდმივი უარყოფისას უსაფრთხო ქართული მინიშნება */}
                {item.status === 'permanently_denied' && (
                  <p className="mt-2.5 border-t border-[#21262D] pt-2.5 text-xs leading-relaxed text-[#F85149]">
                    {item.deniedHint}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        {/* უსაფრთხო შეტყობინების ზოლი (უარყოფისას აპი არასდროს ითიშება) */}
        {feedbackMessage && (
          <div
            role={feedbackTone === 'warning' ? 'alert' : 'status'}
            className={`flex flex-wrap items-start justify-between gap-3 rounded-lg border p-3.5 text-xs ${
              feedbackTone === 'warning'
                ? 'border-[#F85149]/50 bg-[#F85149]/10 text-[#E6EDF3]'
                : feedbackTone === 'success'
                  ? 'border-[#238636]/60 bg-[#238636]/15 text-[#E6EDF3]'
                  : 'border-[#30363D] bg-[#0D1117] text-[#C9D1D9]'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              {feedbackTone === 'warning' && (
                <AlertTriangle
                  className="mt-0.5 h-4 w-4 shrink-0 text-[#F85149]"
                  aria-hidden="true"
                />
              )}
              <span className="leading-relaxed">{feedbackMessage}</span>
            </div>
            {feedbackTone === 'warning' && (
              <button
                type="button"
                onClick={() => void handleOpenSettings()}
                className="shrink-0 font-medium text-[#58A6FF] hover:underline whitespace-nowrap cursor-pointer"
              >
                პარამეტრების გახსნა
              </button>
            )}
          </div>
        )}
      </div>

      {/* პირველი გაშვების ქვედა ზოლი — ყოველთვის იძლევა უსაფრთხო გაგრძელების საშუალებას */}
      {variant === 'first-launch' && onClose && (
        <div className="flex items-center justify-between gap-3 border-t border-[#21262D] px-5 py-3.5">
          <p className="text-[11px] text-[#8B949E]">
            ნებართვების შეცვლა ნებისმიერ დროს შეგიძლიათ: პარამეტრები → ნებართვები.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#30363D] bg-[#0D1117] px-4 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#58A6FF] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {allGranted ? 'გაგრძელება' : 'მოგვიანებით'}
          </button>
        </div>
      )}
    </div>
  );

  if (variant === 'first-launch') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="TPMS BLE სკანერის ნებართვების საწყისი დაყენება"
      >
        {content}
      </div>
    );
  }

  return content;
}
