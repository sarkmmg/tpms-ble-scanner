/**
 * ერთიანი Android ნებართვების მენეჯერი TPMS BLE სკანერისთვის (Capacitor 9).
 *
 * მხოლოდ რეალურად საჭირო ნებართვები Android 11 / 12–15 სპლიტით:
 *  - Bluetooth (Android 12+ / API 31+): BLUETOOTH_SCAN (neverForLocation), BLUETOOTH_CONNECT
 *  - Bluetooth (Android 11 და ძველი / API <= 30): BLUETOOTH, BLUETOOTH_ADMIN
 *  - ლოკაცია (მხოლოდ Android 11-მდე BLE სკანირებისთვის): ACCESS_COARSE_LOCATION, ACCESS_FINE_LOCATION
 *  - შეტყობინებები (Android 13+ / API 33+): POST_NOTIFICATIONS
 */

import { Capacitor, registerPlugin } from '@capacitor/core';

export type PermissionGroupId = 'bluetooth' | 'location' | 'notifications';

export type PermissionStatus = 'granted' | 'prompt' | 'permanently_denied';

export interface PermissionDefinition {
  id: PermissionGroupId;
  /** ქართული დასახელება */
  title: string;
  /** მოკლე ქართული ახსნა OS ფანჯრის გამოჩენამდე */
  rationale: string;
  /** უარყოფისას საჩვენებელი გასაგები ქართული მინიშნება */
  deniedHint: string;
  /** Android სისტემური ნებართვების ზუსტი სახელები მიმდინარე API-სთვის */
  androidPermissions: string[];
  /** საჭიროა თუ არა BLE სკანირებისთვის აუცილებლად */
  requiredForBle: boolean;
  /** მოკლე ტექსტი Android ვერსიის სპლიტის შესახებ */
  apiNote: string;
}

export interface PermissionItemState extends PermissionDefinition {
  status: PermissionStatus;
}

export interface PermissionsSnapshot {
  sdkInt: number;
  isNative: boolean;
  items: PermissionItemState[];
}

interface TpmsPermissionsPlugin {
  checkPermissions(): Promise<{
    sdkInt?: number;
    bluetooth?: PermissionStatus;
    location?: PermissionStatus;
    notifications?: PermissionStatus;
  }>;
  requestPermissions(options: { group: PermissionGroupId }): Promise<{
    sdkInt?: number;
    bluetooth?: PermissionStatus;
    location?: PermissionStatus;
    notifications?: PermissionStatus;
  }>;
  openAppSettings(): Promise<{ opened: boolean }>;
}

const TpmsPermissions = registerPlugin<TpmsPermissionsPlugin>('TpmsPermissions');

/** localStorage გასაღებები პირველი გაშვების და ვებ-სიმულაციის მდგომარეობისთვის */
export const PERMISSIONS_STORAGE_KEYS = {
  FIRST_LAUNCH_COMPLETED: 'tpms_permissions_first_launch_done',
  WEB_PREVIEW_STATE: 'tpms_permissions_web_preview_state',
  WEB_PREVIEW_SDK: 'tpms_permissions_web_preview_sdk',
} as const;

interface WebPreviewPermissionStore {
  statuses: Partial<Record<PermissionGroupId, PermissionStatus>>;
  requestAttempts: Partial<Record<PermissionGroupId, number>>;
}

/**
 * აბრუნებს TPMS BLE სკანერისთვის საჭირო ნებართვების ზუსტ სიას
 * Android API ვერსიის მიხედვით (ზედმეტი ნებართვების გარეშე).
 */
export function getRequiredPermissionsForApi(
  sdkInt: number
): PermissionDefinition[] {
  const list: PermissionDefinition[] = [];

  if (sdkInt >= 31) {
    // Android 12–15: BLUETOOTH_SCAN (neverForLocation) + BLUETOOTH_CONNECT
    list.push({
      id: 'bluetooth',
      title: 'Bluetooth სკანირება და დაკავშირება',
      rationale:
        'საჭიროა საბურავების BLE TPMS სენსორების აღმოსაჩენად და RSSI სიგნალის წასაკითხად ლოკაციის გამოყენების გარეშე.',
      deniedHint:
        'Bluetooth ნებართვის გარეშე TPMS სენსორების სკანირება ვერ დაიწყება. გახსენით პარამეტრები და ჩართეთ „ახლომდებარე მოწყობილობები“.',
      androidPermissions: [
        'android.permission.BLUETOOTH_SCAN (neverForLocation)',
        'android.permission.BLUETOOTH_CONNECT',
      ],
      requiredForBle: true,
      apiNote: 'Android 12–15 (API 31+)',
    });
  } else {
    // Android 11 და უფრო ძველი: BLUETOOTH + BLUETOOTH_ADMIN + Location
    list.push({
      id: 'bluetooth',
      title: 'Bluetooth წვდომა',
      rationale:
        'საჭიროა BLE ადაპტერის გამოსაყენებლად და საბურავების TPMS სენსორებთან სამუშაოდ.',
      deniedHint:
        'ჩართეთ Bluetooth ნებართვა აპლიკაციის პარამეტრებში, რომ სკანერმა წაიკითხოს სენსორები.',
      androidPermissions: [
        'android.permission.BLUETOOTH',
        'android.permission.BLUETOOTH_ADMIN',
      ],
      requiredForBle: true,
      apiNote: 'Android 11 და ძველი (API ≤ 30)',
    });

    list.push({
      id: 'location',
      title: 'ლოკაცია (მხოლოდ BLE სკანირებისთვის)',
      rationale:
        'Android 11 და უფრო ძველ ვერსიებზე სისტემა მოითხოვს ლოკაციის ნებართვას ახლომდებარე BLE მოწყობილობების სკანირებისთვის.',
      deniedHint:
        'Android 11-ზე ლოკაციის ნებართვის გარეშე BLE სკანირება დაბლოკილია. გახსენით პარამეტრები და ჩართეთ ლოკაცია აპლიკაციის გამოყენებისას.',
      androidPermissions: [
        'android.permission.ACCESS_COARSE_LOCATION',
        'android.permission.ACCESS_FINE_LOCATION',
      ],
      requiredForBle: true,
      apiNote: 'მხოლოდ Android 11-მდე (API ≤ 30)',
    });
  }

  if (sdkInt >= 33) {
    // Android 13–15: POST_NOTIFICATIONS განახლების fallback შეტყობინებისთვის
    list.push({
      id: 'notifications',
      title: 'განახლების შეტყობინებები',
      rationale:
        'საჭიროა APK განახლების დასრულებისას fallback შეტყობინების საჩვენებლად, თუ სისტემა შეზღუდავს აპლიკაციის ავტომატურ გახსნას.',
      deniedHint:
        'შეტყობინებები გამორთულია — განახლების შემდეგ აპლიკაციის გასახსნელად მინიშნება ვერ გამოჩნდება. ჩართეთ პარამეტრებში.',
      androidPermissions: ['android.permission.POST_NOTIFICATIONS'],
      requiredForBle: false,
      apiNote: 'Android 13–15 (API 33+)',
    });
  }

  return list;
}

/** აბრუნებს სიმულირებულ Android API ვერსიას ვებ-ბრაუზერის რეჟიმისთვის */
export function getPreviewAndroidSdk(): number {
  try {
    const raw = window.localStorage.getItem(
      PERMISSIONS_STORAGE_KEYS.WEB_PREVIEW_SDK
    );
    const parsed = raw ? Number(raw) : 34;
    if ([30, 31, 33, 34, 35].includes(parsed)) return parsed;
    return 34;
  } catch {
    return 34;
  }
}

/** ცვლის ვებ-ბრაუზერის სატესტო Android API ვერსიას (Android 11 / 12 / 13–15 სპლიტის სანახავად) */
export function setPreviewAndroidSdk(sdkInt: number): void {
  try {
    window.localStorage.setItem(
      PERMISSIONS_STORAGE_KEYS.WEB_PREVIEW_SDK,
      String(sdkInt)
    );
  } catch {
    // localStorage შეზღუდულია
  }
}

function readWebPreviewStore(): WebPreviewPermissionStore {
  try {
    const raw = window.localStorage.getItem(
      PERMISSIONS_STORAGE_KEYS.WEB_PREVIEW_STATE
    );
    if (!raw) {
      return { statuses: {}, requestAttempts: {} };
    }
    const parsed = JSON.parse(raw) as Partial<WebPreviewPermissionStore>;
    return {
      statuses: parsed.statuses ?? {},
      requestAttempts: parsed.requestAttempts ?? {},
    };
  } catch {
    return { statuses: {}, requestAttempts: {} };
  }
}

function writeWebPreviewStore(store: WebPreviewPermissionStore): void {
  try {
    window.localStorage.setItem(
      PERMISSIONS_STORAGE_KEYS.WEB_PREVIEW_STATE,
      JSON.stringify(store)
    );
  } catch {
    // localStorage შეზღუდულია
  }
}

/**
 * ასუფთავებს ვებ-პრევიუს ნებართვების სატესტო მდგომარეობას.
 */
export function resetWebPreviewPermissions(): void {
  try {
    window.localStorage.removeItem(PERMISSIONS_STORAGE_KEYS.WEB_PREVIEW_STATE);
  } catch {
    // იგნორირება
  }
}

/**
 * ამოწმებს, ნანახი აქვს თუ არა მომხმარებელს პირველი გაშვების ნებართვების ეკრანი.
 */
export function hasSeenFirstLaunchPermissions(): boolean {
  try {
    return (
      window.localStorage.getItem(
        PERMISSIONS_STORAGE_KEYS.FIRST_LAUNCH_COMPLETED
      ) === 'true'
    );
  } catch {
    return true;
  }
}

/**
 * აღნიშნავს პირველი გაშვების ნებართვების ფანჯრის დასრულებას ან გადადებას.
 */
export function markFirstLaunchPermissionsSeen(): void {
  try {
    window.localStorage.setItem(
      PERMISSIONS_STORAGE_KEYS.FIRST_LAUNCH_COMPLETED,
      'true'
    );
  } catch {
    // იგნორირება
  }
}

/**
 * ყოველთვის კითხულობს ნებართვების რეალურ სტატუსს Android-ზე (`checkPermissions()`),
 * ხოლო ვებ-ბრაუზერში აბრუნებს ზუსტად სინქრონიზებულ API სპლიტის სტატუსებს.
 */
export async function checkPermissions(): Promise<PermissionsSnapshot> {
  const isNative = Capacitor.isNativePlatform();

  if (isNative) {
    try {
      const nativeResult = await TpmsPermissions.checkPermissions();
      const sdkInt = nativeResult.sdkInt ?? 34;
      const defs = getRequiredPermissionsForApi(sdkInt);

      return {
        sdkInt,
        isNative: true,
        items: defs.map((def) => ({
          ...def,
          status: nativeResult[def.id] ?? 'prompt',
        })),
      };
    } catch {
      // უსაფრთხო fallback — აპი არასდროს ითიშება
      const fallbackDefs = getRequiredPermissionsForApi(34);
      return {
        sdkInt: 34,
        isNative: true,
        items: fallbackDefs.map((def) => ({
          ...def,
          status: 'prompt',
        })),
      };
    }
  }

  // ვებ-ბრაუზერის რეჟიმი: ვკითხულობთ Notification API-ს თუ არსებობს + შენახულ სატესტო სტატუსებს
  const sdkInt = getPreviewAndroidSdk();
  const defs = getRequiredPermissionsForApi(sdkInt);
  const store = readWebPreviewStore();

  const items: PermissionItemState[] = defs.map((def) => {
    let status: PermissionStatus = store.statuses[def.id] ?? 'prompt';
    if (
      def.id === 'notifications' &&
      !store.statuses.notifications &&
      typeof Notification !== 'undefined'
    ) {
      if (Notification.permission === 'granted') status = 'granted';
      else if (Notification.permission === 'denied')
        status = 'permanently_denied';
    }
    return {
      ...def,
      status,
    };
  });

  return {
    sdkInt,
    isNative: false,
    items,
  };
}

/**
 * ითხოვს კონკრეტულ ნებართვის ჯგუფს (`requestPermissions()`).
 * უარყოფისას ან შეცდომისას არასდროს თიშავს აპლიკაციას.
 */
export async function requestPermissionGroup(
  groupId: PermissionGroupId,
  options?: { simulateResult?: PermissionStatus }
): Promise<PermissionsSnapshot> {
  if (Capacitor.isNativePlatform()) {
    try {
      await TpmsPermissions.requestPermissions({ group: groupId });
    } catch {
      // შეცდომას უსაფრთხოდ ვამუშავებთ და ვკითხულობთ რეალურ სტატუსს
    }
    return checkPermissions();
  }

  // ვებ-ბრაუზერის ინტერაქტიული რეჟიმი
  const store = readWebPreviewStore();
  const prevAttempts = store.requestAttempts[groupId] ?? 0;

  if (options?.simulateResult) {
    store.statuses[groupId] = options.simulateResult;
    store.requestAttempts[groupId] = prevAttempts + 1;
    writeWebPreviewStore(store);
    return checkPermissions();
  }

  if (
    groupId === 'notifications' &&
    typeof Notification !== 'undefined' &&
    typeof Notification.requestPermission === 'function'
  ) {
    try {
      const browserPerm = await Notification.requestPermission();
      store.statuses.notifications =
        browserPerm === 'granted'
          ? 'granted'
          : browserPerm === 'denied'
            ? 'permanently_denied'
            : 'prompt';
      store.requestAttempts.notifications = prevAttempts + 1;
      writeWebPreviewStore(store);
      return checkPermissions();
    } catch {
      // iframe-ში Notification.requestPermission შეიძლება დაბლოკილი იყოს
    }
  }

  store.statuses[groupId] = 'granted';
  store.requestAttempts[groupId] = prevAttempts + 1;
  writeWebPreviewStore(store);
  return checkPermissions();
}

/**
 * თანმიმდევრულად (გადაფარვის გარეშე) ითხოვს მხოლოდ არამიცემულ ნებართვებს,
 * რომელთა სტატუსიც არის `prompt` (გასააქტიურებელია).
 */
export async function requestAllMissingPermissions(
  onStepChange?: (groupId: PermissionGroupId | null) => void
): Promise<{
  snapshot: PermissionsSnapshot;
  requestedCount: number;
  hasPermanentlyDenied: boolean;
}> {
  let snapshot = await checkPermissions();
  const pendingGroups = snapshot.items
    .filter((item) => item.status === 'prompt')
    .map((item) => item.id);

  let requestedCount = 0;

  for (const groupId of pendingGroups) {
    onStepChange?.(groupId);
    snapshot = await requestPermissionGroup(groupId);
    requestedCount += 1;
  }

  onStepChange?.(null);

  const hasPermanentlyDenied = snapshot.items.some(
    (item) => item.status === 'permanently_denied'
  );

  return {
    snapshot,
    requestedCount,
    hasPermanentlyDenied,
  };
}

/**
 * ხსნის Android სისტემურ პარამეტრებს (`ACTION_APPLICATION_DETAILS_SETTINGS`).
 */
export async function openAndroidAppSettings(): Promise<{
  opened: boolean;
  message: string;
}> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await TpmsPermissions.openAppSettings();
      if (res.opened) {
        return {
          opened: true,
          message:
            'გახსნილია სისტემური პარამეტრები — დაბრუნებისას სტატუსები ავტომატურად განახლდება.',
        };
      }
    } catch {
      // უსაფრთხო fallback შეტყობინება
    }
    return {
      opened: false,
      message:
        'პარამეტრების ავტომატური გახსნა ვერ მოხერხდა. გახსენით: პარამეტრები → აპლიკაციები → TPMS BLE სკანერი → ნებართვები.',
    };
  }

  return {
    opened: false,
    message:
      'Android მოწყობილობაზე ეს ღილაკი პირდაპირ ხსნის ACTION_APPLICATION_DETAILS_SETTINGS ეკრანს (პარამეტრები → TPMS BLE სკანერი → ნებართვები).',
  };
}
