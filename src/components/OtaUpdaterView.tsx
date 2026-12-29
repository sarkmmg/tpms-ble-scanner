/**
 * OTA განახლებების მართვის და შემოწმების პანელი TPMS BLE სკანერისთვის.
 * უზრუნველყოფს GitHub Releases შემოწმებას, ვერსიების მონიტორინგს,
 * UpdateModal-ის გახსნას და changelogParser-ის ცოცხალ ტესტირებას.
 */

import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { CheckCircle2, Eye, RefreshCw, RotateCcw } from 'lucide-react';
import {
  BASE_APK_VERSION,
  clearStoredOtaVersion,
  getCurrentAppVersion,
  getSavedRepoConfig,
  getStoredOtaVersion,
  saveRepoConfig,
  type OtaUpdateCheckResult,
} from '../services/updater';
import {
  HAS_GEORGIAN_REGEX,
  parseChangelogItems,
} from '../utils/changelogParser';

interface OtaUpdaterViewProps {
  /** მიმდინარე აქტიური ვერსია */
  currentVersion: string;
  /** GitHub შემოწმების ბოლო შედეგი */
  lastCheck: OtaUpdateCheckResult | null;
  /** მიმდინარეობს თუ არა შემოწმება */
  isChecking: boolean;
  /** შემოწმების შეცდომა */
  checkError: string | null;
  /** GitHub-ზე განახლების შემოწმების გაშვება */
  onRunCheck: (owner: string, repo: string) => void;
  /** მოდალის გახსნა ნაპოვნი ან სატესტო რელიზით */
  onOpenModalPreview: (mode: 'available' | 'whats-new') => void;
  /** ვერსიის მდგომარეობის განახლება UI-ში */
  onVersionReset: () => void;
}

const SAMPLE_RELEASE_TEXT = `## ცვლილებები TPMS Scanner-ში
- დაემატა სწრაფი BLE RSSI ფილტრაცია და Bug Fixes
- ბმული დარჩება უცვლელი: https://github.com/sarkmmg/tpms-scanner/releases
- ფაილის გზა: src/services/updater.ts და დომენი tpms-scanner.ge`;

export function OtaUpdaterView({
  currentVersion,
  lastCheck,
  isChecking,
  checkError,
  onRunCheck,
  onOpenModalPreview,
  onVersionReset,
}: OtaUpdaterViewProps) {
  const initialRepo = useMemo(() => getSavedRepoConfig(), []);
  const [owner, setOwner] = useState(initialRepo.owner);
  const [repo, setRepo] = useState(initialRepo.repo);
  const [parserSample, setParserSample] = useState(SAMPLE_RELEASE_TEXT);

  const storedOtaVersion = getStoredOtaVersion();
  const isNative = Capacitor.isNativePlatform();
  const parsedPreviewItems = useMemo(
    () => parseChangelogItems(parserSample),
    [parserSample]
  );
  const hasGeorgian = HAS_GEORGIAN_REGEX.test(parserSample);

  const handleCheckSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    saveRepoConfig({ owner, repo });
    onRunCheck(owner, repo);
  };

  const handleResetOtaVersion = () => {
    clearStoredOtaVersion();
    onVersionReset();
  };

  return (
    <div className="space-y-6">
      {/* ზედა ორი სვეტი: GitHub Releases შემოწმება და ვერსიის მდგომარეობა */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_380px] items-start">
        <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-5 space-y-5">
          <div className="border-b border-[#21262D] pb-4">
            <h1 className="text-base font-semibold text-[#E6EDF3]">
              უწყვეტი OTA განახლება (Capacitor 9)
            </h1>
            <p className="mt-1 text-xs text-[#8B949E]">
              ამოწმებს GitHub-ის ბოლო რელიზის <span className="font-mono text-[#C9D1D9]">dist.zip</span> ბანდლს და ააქტიურებს <span className="font-mono text-[#C9D1D9]">@capgo/capacitor-updater</span>-ით.
            </p>
          </div>

          <form onSubmit={handleCheckSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="ota-owner-input"
                  className="mb-1.5 block text-xs font-medium text-[#C9D1D9]"
                >
                  GitHub მფლობელი (Owner)
                </label>
                <input
                  id="ota-owner-input"
                  type="text"
                  value={owner}
                  onChange={(e) => setOwner(e.target.value)}
                  placeholder="sarkmmg"
                  className="w-full rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#E6EDF3] placeholder-[#484F58] focus:border-[#58A6FF] focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="ota-repo-input"
                  className="mb-1.5 block text-xs font-medium text-[#C9D1D9]"
                >
                  რეპოზიტორია (Repo)
                </label>
                <input
                  id="ota-repo-input"
                  type="text"
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                  placeholder="tpms-ble-scanner"
                  className="w-full rounded-lg border border-[#30363D] bg-[#0D1117] px-3 py-2 font-mono text-xs text-[#E6EDF3] placeholder-[#484F58] focus:border-[#58A6FF] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={isChecking}
                className="inline-flex items-center gap-2 rounded-lg bg-[#238636] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#2EA043] disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${isChecking ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                {isChecking ? 'მიმდინარეობს შემოწმება...' : 'განახლების შემოწმება'}
              </button>

              <button
                type="button"
                onClick={() => onOpenModalPreview('available')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#0D1117] px-3.5 py-2 text-xs font-medium text-[#E6EDF3] transition-colors hover:border-[#58A6FF] whitespace-nowrap cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5 text-[#58A6FF]" aria-hidden="true" />
                განახლების ფანჯარა
              </button>

              <button
                type="button"
                onClick={() => onOpenModalPreview('whats-new')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#30363D] bg-[#0D1117] px-3.5 py-2 text-xs font-medium text-[#C9D1D9] transition-colors hover:border-[#484F58] hover:text-[#E6EDF3] whitespace-nowrap cursor-pointer"
              >
                „რა განახლდა“ ნიმუში
              </button>
            </div>
          </form>

          {/* შემოწმების შედეგი ან შეცდომა */}
          {checkError && (
            <div
              role="alert"
              className="rounded-lg border border-[#F85149]/50 bg-[#F85149]/10 p-3.5 text-xs text-[#E6EDF3]"
            >
              {checkError}
            </div>
          )}

          {lastCheck && !checkError && (
            <div className="rounded-lg border border-[#21262D] bg-[#0D1117] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#E6EDF3]">
                  {lastCheck.message}
                </span>
                <span className="font-mono text-[#3FB950] tabular-nums">
                  v{lastCheck.currentVersion} → v{lastCheck.latestVersion}
                </span>
              </div>
              <p className="text-[#8B949E]">
                dist.zip სტატუსი:{' '}
                <span className="font-mono text-[#C9D1D9]">
                  {lastCheck.distZipUrl ? 'ნაპოვნია' : 'არ მოიძებნა'}
                </span>
              </p>
            </div>
          )}
        </section>

        {/* მიმდინარე ვერსიების ინფორმაცია */}
        <aside className="rounded-xl border border-[#30363D] bg-[#161B22] p-5 space-y-4">
          <h2 className="text-sm font-semibold text-[#E6EDF3] border-b border-[#21262D] pb-3">
            ვერსიის და გარემოს მდგომარეობა
          </h2>

          <dl className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#8B949E]">აქტიური ვერსია</dt>
              <dd className="font-mono font-semibold text-[#3FB950] tabular-nums">
                v{currentVersion || getCurrentAppVersion()}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#8B949E]">APK საბაზისო ვერსია</dt>
              <dd className="font-mono text-[#E6EDF3] tabular-nums">
                v{BASE_APK_VERSION}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#8B949E]">ბოლო OTA ვერსია</dt>
              <dd className="font-mono text-[#C9D1D9] tabular-nums">
                {storedOtaVersion ? `v${storedOtaVersion}` : 'არ არის'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-2">
              <dt className="text-[#8B949E]">გარემო</dt>
              <dd className="font-mono text-[#C9D1D9]">
                {isNative ? 'Capacitor Native' : 'ვებ-ბრაუზერი'}
              </dd>
            </div>
          </dl>

          <div className="border-t border-[#21262D] pt-3 space-y-2.5 text-[11px] leading-relaxed text-[#8B949E]">
            <p className="flex items-start gap-2">
              <CheckCircle2
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3FB950]"
                aria-hidden="true"
              />
              <span>
                ახალი OTA ვერსია localStorage-ში იწერება მხოლოდ{' '}
                <span className="font-mono text-[#C9D1D9]">
                  CapacitorUpdater.set()
                </span>
                -ის წარმატების შემდეგ.
              </span>
            </p>
            {storedOtaVersion && (
              <button
                type="button"
                onClick={handleResetOtaVersion}
                className="inline-flex items-center gap-1.5 text-xs text-[#8B949E] hover:text-[#E6EDF3] cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                OTA ვერსიის განულება
              </button>
            )}
          </div>
        </aside>
      </div>

      {/* changelogParser.ts ცოცხალი შემმოწმებელი */}
      <section className="rounded-xl border border-[#30363D] bg-[#161B22] p-5 space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#21262D] pb-3">
          <div>
            <h2 className="text-sm font-semibold text-[#E6EDF3]">
              Changelog პარსერის შემოწმება
            </h2>
            <p className="mt-0.5 text-xs text-[#8B949E]">
              ამოწმებს <span className="font-mono text-[#C9D1D9]">HAS_GEORGIAN_REGEX</span>-ს, იცავს URL/დომენ/ფაილის გზებს და ინგლისურ ტექსტზე აბრუნებს ქართულ fallback-ს.
            </p>
          </div>
          <span className="font-mono text-xs text-[#8B949E]">
            ქართული სიმბოლოები: {hasGeorgian ? 'ნაპოვნია' : 'არ არის (Fallback)'}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label
              htmlFor="changelog-raw-input"
              className="mb-1.5 block text-xs font-medium text-[#C9D1D9]"
            >
              რელიზის საწყისი ტექსტი
            </label>
            <textarea
              id="changelog-raw-input"
              rows={5}
              value={parserSample}
              onChange={(e) => setParserSample(e.target.value)}
              className="w-full rounded-lg border border-[#30363D] bg-[#0D1117] p-3 font-mono text-xs text-[#E6EDF3] focus:border-[#58A6FF] focus:outline-none"
            />
          </div>

          <div>
            <p className="mb-1.5 text-xs font-medium text-[#C9D1D9]">
              დამუშავებული შედეგი („ცვლილებები და გაუმჯობესებები“)
            </p>
            <div className="min-h-[116px] rounded-lg border border-[#21262D] bg-[#0D1117] p-3.5">
              <ul className="space-y-2 text-xs text-[#E6EDF3]">
                {parsedPreviewItems.map((line, i) => (
                  <li key={`${i}-${line}`} className="flex items-start gap-2">
                    <span
                      className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#3FB950]"
                      aria-hidden="true"
                    />
                    <span className="break-all">{line}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
