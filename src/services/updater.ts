/**
 * უწყვეტი OTA განახლების სერვისი Capacitor 9 + @capgo/capacitor-updater-ისთვის.
 * ამოწმებს GitHub-ის ბოლო რელიზს, ადარებს semver ვერსიას, პოულობს `dist.zip`
 * არტეფაქტს, ტვირთავს და რთავს განახლებას.
 *
 * კრიტიკული წესი: ახალი OTA ვერსია localStorage-ში იწერება მხოლოდ
 * `CapacitorUpdater.set(bundle)`-ის წარმატების შემდეგ.
 */

import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { CapacitorUpdater, type BundleInfo } from '@capgo/capacitor-updater';
import {
  DEFAULT_GEORGIAN_CHANGELOG,
  parseChangelogItems,
  parseReleaseChangelog,
} from '../utils/changelogParser';
import { openExternalUrl } from './bleScanner';

/** localStorage გასაღებები OTA მდგომარეობისა და GitHub რეპოზიტორიის პარამეტრებისთვის */
export const OTA_STORAGE_KEYS = {
  /** ბოლო წარმატებით დაყენებული OTA ვერსია (იწერება მხოლოდ set()-ის შემდეგ) */
  APPLIED_OTA_VERSION: 'tpms_ota_applied_version',
  /** GitHub რეპოზიტორიის მფლობელი და სახელი (JSON) */
  REPO_CONFIG: 'tpms_ota_repo_config',
} as const;

/** APK-ის საბაზისო ვერსია (შეიძლება გადაიწეროს VITE_APP_VERSION ცვლადით) */
const envVars = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;

export const BASE_APK_VERSION = envVars?.VITE_APP_VERSION?.trim() || '1.0.0';

/** ნაგულისხმევი GitHub რეპოზიტორიის პარამეტრები */
export const DEFAULT_GITHUB_REPO: GitHubRepoConfig = {
  owner: envVars?.VITE_OTA_GITHUB_OWNER?.trim() || 'sarkmmg',
  repo: envVars?.VITE_OTA_GITHUB_REPO?.trim() || 'tpms-ble-scanner',
};

export interface GitHubRepoConfig {
  owner: string;
  repo: string;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
  size: number;
  content_type?: string;
}

interface GitHubLatestReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: string[];
}

export interface OtaUpdateCheckResult {
  /** არის თუ არა ხელმისაწვდომი უფრო ახალი ვერსია */
  hasUpdate: boolean;
  /** აპლიკაციის მიმდინარე ვერსია (APK ან ბოლო წარმატებული OTA) */
  currentVersion: string;
  /** GitHub-ის ბოლო რელიზის ვერსია */
  latestVersion: string;
  /** `dist.zip` ფაილის პირდაპირი ჩამოტვირთვის ბმული */
  distZipUrl: string | null;
  /** `dist.zip` ფაილის ზომა ბაიტებში */
  distZipSize: number | null;
  /** `.apk` ფაილის პირდაპირი ჩამოტვირთვის ბმული (native განახლებისთვის) */
  apkUrl: string | null;
  /** `.apk` ფაილის ზომა ბაიტებში */
  apkSize: number | null;
  /** `.apk` ფაილის სახელი */
  apkFileName: string | null;
  /** საჭიროა თუ არა native APK განახლება (მაგ. major ვერსია ან dist.zip-ის არარსებობა) */
  requiresNativeApk: boolean;
  /** დამუშავებული ქართული აღწერა */
  changelog: string;
  /** ქართული ცვლილებების სია პუნქტებად */
  changelogItems: string[];
  /** რელიზის სათაური */
  releaseName: string;
  /** გამოქვეყნების თარიღი (ISO) */
  publishedAt: string | null;
  /** GitHub რელიზის გვერდის ბმული */
  releaseUrl: string | null;
  /** სტატუსის შეტყობინება ქართულად */
  message: string;
}

export interface OtaApplyProgress {
  stage: 'downloading' | 'applying' | 'completed';
  percent: number;
  message: string;
}

export interface OtaApplyResult {
  success: boolean;
  appliedVersion: string;
  bundle?: BundleInfo;
  message: string;
}

/**
 * ასუფთავებს ვერსიის სტრიქონს საწყისი `v` პრეფიქსისგან (მაგ. `v1.2.3` -> `1.2.3`).
 */
export function normalizeVersion(rawVersion: string): string {
  return rawVersion.trim().replace(/^[vV]/, '');
}

/**
 * შლის semver სტრიქონს კომპონენტებად (`major.minor.patch[-prerelease]`).
 */
export function parseSemver(rawVersion: string): ParsedSemver | null {
  const cleaned = normalizeVersion(rawVersion).split('+')[0];
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?$/.exec(
    cleaned
  );
  if (!match) return null;

  return {
    major: Number(match[1]),
    minor: match[2] !== undefined ? Number(match[2]) : 0,
    patch: match[3] !== undefined ? Number(match[3]) : 0,
    prerelease: match[4] ? match[4].split('.') : [],
  };
}

/**
 * ადარებს ორ semver ვერსიას:
 *  > 0 თუ `a > b`
 *  < 0 თუ `a < b`
 *    0 თუ ტოლია
 */
export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);

  if (!pa || !pb) {
    return normalizeVersion(a).localeCompare(normalizeVersion(b), undefined, {
      numeric: true,
    });
  }

  if (pa.major !== pb.major) return pa.major - pb.major;
  if (pa.minor !== pb.minor) return pa.minor - pb.minor;
  if (pa.patch !== pb.patch) return pa.patch - pb.patch;

  // სტაბილური ვერსია ყოველთვის უფრო ახალია, ვიდრე pre-release (მაგ. 1.2.0 > 1.2.0-beta.1)
  if (pa.prerelease.length === 0 && pb.prerelease.length === 0) return 0;
  if (pa.prerelease.length === 0) return 1;
  if (pb.prerelease.length === 0) return -1;

  const maxLen = Math.max(pa.prerelease.length, pb.prerelease.length);
  for (let i = 0; i < maxLen; i++) {
    const idA = pa.prerelease[i];
    const idB = pb.prerelease[i];
    if (idA === undefined) return -1;
    if (idB === undefined) return 1;

    const numA = /^\d+$/.test(idA) ? Number(idA) : null;
    const numB = /^\d+$/.test(idB) ? Number(idB) : null;

    if (numA !== null && numB !== null) {
      if (numA !== numB) return numA - numB;
    } else if (numA !== null) {
      return -1;
    } else if (numB !== null) {
      return 1;
    } else if (idA !== idB) {
      return idA.localeCompare(idB);
    }
  }

  return 0;
}

/**
 * კითხულობს localStorage-ში შენახულ GitHub რეპოზიტორიის პარამეტრებს.
 */
export function getSavedRepoConfig(): GitHubRepoConfig {
  try {
    const raw = window.localStorage.getItem(OTA_STORAGE_KEYS.REPO_CONFIG);
    if (!raw) return DEFAULT_GITHUB_REPO;
    const parsed = JSON.parse(raw) as Partial<GitHubRepoConfig>;
    const owner = parsed.owner?.trim();
    const repo = parsed.repo?.trim();
    if (owner && repo) {
      return { owner, repo };
    }
    return DEFAULT_GITHUB_REPO;
  } catch {
    return DEFAULT_GITHUB_REPO;
  }
}

/**
 * ინახავს GitHub რეპოზიტორიის მფლობელს და სახელს localStorage-ში.
 */
export function saveRepoConfig(config: GitHubRepoConfig): void {
  try {
    window.localStorage.setItem(
      OTA_STORAGE_KEYS.REPO_CONFIG,
      JSON.stringify({
        owner: config.owner.trim(),
        repo: config.repo.trim(),
      })
    );
  } catch {
    // localStorage შეზღუდულია
  }
}

/**
 * აბრუნებს ბოლო წარმატებით დაყენებულ OTA ვერსიას localStorage-დან.
 */
export function getStoredOtaVersion(): string | null {
  try {
    const saved = window.localStorage.getItem(
      OTA_STORAGE_KEYS.APPLIED_OTA_VERSION
    );
    return saved && parseSemver(saved) ? normalizeVersion(saved) : null;
  } catch {
    return null;
  }
}

/**
 * წერს წარმატებით გააქტიურებულ OTA ვერსიას localStorage-ში.
 * გამოიძახება მხოლოდ `CapacitorUpdater.set()`-ის წარმატების შემდეგ!
 */
function saveAppliedOtaVersion(version: string): void {
  try {
    window.localStorage.setItem(
      OTA_STORAGE_KEYS.APPLIED_OTA_VERSION,
      normalizeVersion(version)
    );
  } catch {
    // localStorage შეზღუდულია
  }
}

/**
 * ასუფთავებს შენახულ OTA ვერსიას (მაგალითად, ხელით გადატვირთვის ან ტესტირებისას).
 */
export function clearStoredOtaVersion(): void {
  try {
    window.localStorage.removeItem(OTA_STORAGE_KEYS.APPLIED_OTA_VERSION);
  } catch {
    // იგნორირება
  }
}

/**
 * ადგენს აპლიკაციის მიმდინარე აქტიურ ვერსიას:
 * ადარებს APK-ის საბაზისო ვერსიას და ბოლო წარმატებულ OTA ვერსიას
 * და აბრუნებს უფრო ახალს (თუ მომხმარებელმა უფრო ახალი APK დააყენა, APK ვერსია პრიორიტეტულია).
 */
export function getCurrentAppVersion(baseApkVersion = BASE_APK_VERSION): string {
  const normalizedBase = normalizeVersion(baseApkVersion);
  const storedOta = getStoredOtaVersion();
  if (!storedOta) return normalizedBase;

  return compareSemver(storedOta, normalizedBase) > 0
    ? storedOta
    : normalizedBase;
}

/**
 * ატყობინებს `@capgo/capacitor-updater`-ს აპლიკაციის გაშვებისას,
 * რომ ბანდლი წარმატებით ჩაიტვირთა (თავიდან აიცილებს 10-წამიან ავტომატურ rollback-ს).
 * ასევე ასინქრონიზებს რეალურად აქტიურ OTA ვერსიას localStorage-თან.
 */
export async function notifyOtaAppReady(): Promise<void> {
  if (!Capacitor.isNativePlatform()) {
    return;
  }

  try {
    const result = await CapacitorUpdater.notifyAppReady();
    const activeVersion = result?.bundle?.version;
    if (
      activeVersion &&
      result.bundle.id !== 'builtin' &&
      parseSemver(activeVersion)
    ) {
      // ბანდლი უკვე რეალურად გაშვებულია მოწყობილობაზე — ვასინქრონიზებთ ვერსიას
      saveAppliedOtaVersion(activeVersion);
    }
  } catch {
    // არანატივ გარემოში ან პლაგინის არარსებობისას შეცდომას არ ვაგდებთ
  }
}

/**
 * ამოწმებს GitHub-ის ბოლო რელიზს:
 * `GET https://api.github.com/repos/<owner>/<repo>/releases/latest`
 * ადარებს semver ვერსიას და ეძებს `dist.zip` ფაილს რელიზის არტეფაქტებში.
 */
export async function checkForOtaUpdate(options?: {
  repoConfig?: GitHubRepoConfig;
  baseApkVersion?: string;
  signal?: AbortSignal;
}): Promise<OtaUpdateCheckResult> {
  const repoConfig = options?.repoConfig ?? getSavedRepoConfig();
  const owner = repoConfig.owner.trim();
  const repo = repoConfig.repo.trim();

  if (!owner || !repo) {
    throw new Error('მიუთითეთ GitHub რეპოზიტორიის მფლობელი და სახელი');
  }

  const currentVersion = getCurrentAppVersion(options?.baseApkVersion);
  const endpoint = `https://api.github.com/repos/${encodeURIComponent(
    owner
  )}/${encodeURIComponent(repo)}/releases/latest`;

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: options?.signal,
    });
  } catch {
    throw new Error(
      'GitHub სერვერთან დაკავშირება ვერ მოხერხდა. შეამოწმეთ ინტერნეტ კავშირი.'
    );
  }

  if (response.status === 404) {
    throw new Error(
      `რელიზი ვერ მოიძებნა (${owner}/${repo}). დარწმუნდით, რომ რეპოზიტორია საჯაროა და გამოქვეყნებულია release.`
    );
  }

  if (response.status === 403) {
    throw new Error(
      'GitHub API ლიმიტი დროებით ამოწურულია. სცადეთ რამდენიმე წუთში.'
    );
  }

  if (!response.ok) {
    throw new Error(
      `განახლების შემოწმების შეცდომა (HTTP ${response.status}).`
    );
  }

  const release = (await response.json()) as GitHubLatestReleaseResponse;
  const rawLatest = release.tag_name || release.name || '';
  const latestVersion = normalizeVersion(rawLatest);

  if (!latestVersion || !parseSemver(latestVersion)) {
    throw new Error(
      `რელიზის ვერსია არასწორი semver ფორმატისაა: „${rawLatest || 'ცარიელი'}“`
    );
  }

  const isNewer = compareSemver(latestVersion, currentVersion) > 0;
  const distZipAsset =
    release.assets?.find(
      (asset) => asset.name.toLowerCase() === 'dist.zip'
    ) ?? null;
  const apkAsset =
    release.assets?.find((asset) =>
      asset.name.toLowerCase().endsWith('.apk')
    ) ?? null;

  const isHttpsUrl = (url: string | undefined | null): string | null => {
    const trimmed = url?.trim();
    return trimmed && trimmed.startsWith('https://') ? trimmed : null;
  };

  const distZipUrl = isHttpsUrl(distZipAsset?.browser_download_url);
  const apkUrl = isHttpsUrl(apkAsset?.browser_download_url);

  const parsedCurrent = parseSemver(currentVersion);
  const parsedLatest = parseSemver(latestVersion);
  const isMajorUpgrade =
    parsedCurrent !== null &&
    parsedLatest !== null &&
    parsedLatest.major > parsedCurrent.major;
  const bodyRequestsNative = /\[native-apk\]/i.test(release.body ?? '');
  const requiresNativeApk =
    isNewer &&
    Boolean(apkUrl) &&
    (!distZipUrl || isMajorUpgrade || bodyRequestsNative);

  const changelog = parseReleaseChangelog(release.body);
  const changelogItems = parseChangelogItems(release.body);

  let message: string;
  if (!isNewer) {
    message = 'თქვენ გაქვთ უახლესი ვერსია';
  } else if (requiresNativeApk) {
    message = `ხელმისაწვდომია ახალი APK განახლება: v${currentVersion} → v${latestVersion}`;
  } else if (distZipUrl) {
    message = `ხელმისაწვდომია ახალი OTA განახლება: v${currentVersion} → v${latestVersion}`;
  } else {
    message = `ნაპოვნია ახალი ვერსია (v${latestVersion}), მაგრამ რელიზში dist.zip ან APK ფაილი არ არის.`;
  }

  return {
    hasUpdate: isNewer,
    currentVersion,
    latestVersion,
    distZipUrl,
    distZipSize: distZipUrl ? (distZipAsset?.size ?? null) : null,
    apkUrl,
    apkSize: apkUrl ? (apkAsset?.size ?? null) : null,
    apkFileName: apkUrl ? (apkAsset?.name ?? null) : null,
    requiresNativeApk,
    changelog: changelog || DEFAULT_GEORGIAN_CHANGELOG,
    changelogItems,
    releaseName: release.name?.trim() || `v${latestVersion}`,
    publishedAt: release.published_at ?? null,
    releaseUrl: release.html_url ?? null,
    message,
  };
}

/**
 * ჩამოტვირთავს `dist.zip` ვებ/UI ბანდლს და ააქტიურებს `@capgo/capacitor-updater`-ით:
 *   1) `CapacitorUpdater.download({ url: distZipUrl, version })`
 *   2) `CapacitorUpdater.set(bundle)`
 *
 * კრიტიკული წესი: ახალი OTA ვერსია localStorage-ში იწერება მხოლოდ
 * `CapacitorUpdater.set(bundle)`-ის წარმატების შემდეგ, რათა შეცდომისას
 * აპლიკაცია არ გაიჭედოს „უკვე განახლებულ“ მდგომარეობაში.
 */
export async function downloadAndApplyOtaUpdate(
  update: Pick<OtaUpdateCheckResult, 'distZipUrl' | 'latestVersion'>,
  onProgress?: (progress: OtaApplyProgress) => void
): Promise<OtaApplyResult> {
  const cleanUrl = update.distZipUrl?.trim();
  if (!cleanUrl || !cleanUrl.startsWith('https://')) {
    throw new Error(
      'OTA პაკეტის ბმული არავალიდურია — სცადეთ APK ფაილის ჩამოტვირთვა'
    );
  }

  if (!Capacitor.isNativePlatform()) {
    throw new Error(
      'OTA ბანდლის ჩამოტვირთვა მუშაობს მხოლოდ Android აპლიკაციაში — შეგიძლიათ ჩამოტვირთოთ APK ფაილი'
    );
  }

  // სუფთა semver ვერსია "v"-ს გარეშე (მაგ. "1.0.8")
  const version = normalizeVersion(update.latestVersion);
  if (!parseSemver(version)) {
    throw new Error(
      'განახლების ვერსიის ფორმატი არასწორია — სცადეთ APK ფაილის ჩამოტვირთვა'
    );
  }

  let downloadListener: PluginListenerHandle | null = null;
  let stage: 'download' | 'set' = 'download';

  try {
    onProgress?.({
      stage: 'downloading',
      percent: 0,
      message: `მიმდინარეობს ვერსია ${version}-ის ჩამოტვირთვა...`,
    });

    // ჩამოტვირთვის პროგრესის მოსმენა (Capacitor Updater v9 updaterEvent)
    downloadListener = await CapacitorUpdater.addListener(
      'updaterEvent',
      (event) => {
        if (event.type !== 'download') return;
        const pct = Math.max(0, Math.min(100, Math.round(event.data.percent)));
        onProgress?.({
          stage: 'downloading',
          percent: pct,
          message: `იტვირთება განახლება (${pct}%)...`,
        });
      }
    );

    // ნაბიჯი 1: ვებ/UI ბანდლის ჩამოტვირთვა (https:// browser_download_url + სუფთა semver)
    stage = 'download';
    const bundle = await CapacitorUpdater.download({
      url: cleanUrl,
      version,
    });

    onProgress?.({
      stage: 'applying',
      percent: 100,
      message: `მიმდინარეობს ვერსია ${version}-ის გააქტიურება...`,
    });

    // ნაბიჯი 2: ჩამოტვირთული ბანდლის გაშვება
    stage = 'set';
    await CapacitorUpdater.set(bundle);

    // კრიტიკული წესი: ვერსიის შენახვა ხდება მხოლოდ CapacitorUpdater.set()-ის წარმატების შემდეგ
    saveAppliedOtaVersion(version);

    onProgress?.({
      stage: 'completed',
      percent: 100,
      message: `განახლება ${version} წარმატებით გააქტიურდა.`,
    });

    return {
      success: true,
      appliedVersion: version,
      bundle,
      message: `ვერსია ${version} წარმატებით დაყენდა.`,
    };
  } catch {
    // შეცდომისას localStorage-ში ვერსიას არ ვცვლით და ვაჩვენებთ სუფთა ქართულ მინიშნებას
    if (stage === 'set') {
      throw new Error(
        'OTA განახლების გააქტიურება ვერ მოხერხდა — სცადეთ APK ფაილის ჩამოტვირთვა'
      );
    }
    throw new Error(
      'OTA პაკეტის ჩამოტვირთვა ვერ მოხერხდა — სცადეთ APK ფაილის ჩამოტვირთვა'
    );
  } finally {
    if (downloadListener) {
      try {
        await downloadListener.remove();
      } catch {
        // მსმენელის გათიშვის იგნორირება
      }
    }
  }
}

/**
 * იწყებს native APK ფაილის ჩამოტვირთვას/ინსტალაციას (Android-ზე სისტემური
 * ბრაუზერის/ინსტალერის ინტენტით, ვებში — პირდაპირი ჩამოტვირთვით).
 */
export async function downloadAndInstallApk(
  update: Pick<OtaUpdateCheckResult, 'apkUrl' | 'apkFileName' | 'latestVersion'>,
  onProgress?: (progress: OtaApplyProgress) => void
): Promise<void> {
  if (!update.apkUrl) {
    throw new Error('რელიზში APK ფაილის ბმული ვერ მოიძებნა.');
  }

  const version = normalizeVersion(update.latestVersion);
  onProgress?.({
    stage: 'downloading',
    percent: 35,
    message: `იწყება ${update.apkFileName || `v${version}.apk`}-ის ჩამოტვირთვა...`,
  });

  const opened = await openExternalUrl(update.apkUrl);
  if (!opened) {
    throw new Error('APK ფაილის ჩამოტვირთვის გახსნა ვერ მოხერხდა.');
  }

  onProgress?.({
    stage: 'completed',
    percent: 100,
    message: 'APK ჩამოტვირთვა დაწყებულია — დასრულებისას დაადასტურეთ ინსტალაცია.',
  });
}

/**
 * სრული ავტომატური OTA ციკლი: ამოწმებს GitHub რელიზს და სიახლის არსებობისას
 * პირდაპირ ტვირთავს და ააქტიურებს `dist.zip` ბანდლს.
 */
export async function runSeamlessOtaUpdate(options?: {
  repoConfig?: GitHubRepoConfig;
  baseApkVersion?: string;
  onProgress?: (progress: OtaApplyProgress) => void;
}): Promise<OtaUpdateCheckResult & { applied: boolean }> {
  const checkResult = await checkForOtaUpdate({
    repoConfig: options?.repoConfig,
    baseApkVersion: options?.baseApkVersion,
  });

  if (!checkResult.hasUpdate || !checkResult.distZipUrl) {
    return {
      ...checkResult,
      applied: false,
    };
  }

  await downloadAndApplyOtaUpdate(checkResult, options?.onProgress);

  return {
    ...checkResult,
    applied: true,
    message: `OTA განახლება (${checkResult.latestVersion}) წარმატებით გაეშვა.`,
  };
}
