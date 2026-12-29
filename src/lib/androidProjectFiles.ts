import buildApkYml from '@/.github/workflows/build-apk.yml?raw';
import settingsGradle from '@/settings.gradle.kts?raw';
import rootBuildGradle from '@/build.gradle.kts?raw';
import gradleProps from '@/gradle.properties?raw';
import appBuildGradle from '@/app/build.gradle.kts?raw';
import androidManifest from '@/app/src/main/AndroidManifest.xml?raw';
import mainActivityKt from '@/app/src/main/java/com/example/tpmsscanner/MainActivity.kt?raw';
import tpmsModelsKt from '@/app/src/main/java/com/example/tpmsscanner/TpmsModels.kt?raw';
import tpmsStorageKt from '@/app/src/main/java/com/example/tpmsscanner/TpmsStorage.kt?raw';
import bleTpmsScannerKt from '@/app/src/main/java/com/example/tpmsscanner/BleTpmsScanner.kt?raw';
import tpmsScreenKt from '@/app/src/main/java/com/example/tpmsscanner/ui/TpmsScreen.kt?raw';
import updateReceiverJava from '@/android/app/src/main/java/com/example/tpmsscanner/UpdateReceiver.java?raw';
import permissionsManagerJava from '@/android/app/src/main/java/com/example/tpmsscanner/PermissionsManager.java?raw';
import permissionsPluginJava from '@/android/app/src/main/java/com/example/tpmsscanner/TpmsPermissionsPlugin.java?raw';
import blePluginJava from '@/android/app/src/main/java/com/example/tpmsscanner/TpmsBlePlugin.java?raw';
import { triggerZipDownload } from './zipBuilder';

export interface AndroidProjectFile {
  path: string;
  label: string;
  language: 'kotlin' | 'xml' | 'yaml' | 'gradle' | 'properties';
  group: 'Kotlin წყარო' | 'Android კონფიგურაცია' | 'CI / Gradle';
  description: string;
  content: string;
}

export const ANDROID_PROJECT_FILES: AndroidProjectFile[] = [
  {
    path: 'android/app/src/main/java/com/example/tpmsscanner/TpmsBlePlugin.java',
    label: 'TpmsBlePlugin.java',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'რეალური BLE TPMS სკანერი ორმაგი RSSI დიაპაზონით (-45..-40 დაწყვილება / -95 მონიტორინგი)',
    content: blePluginJava,
  },
  {
    path: 'app/src/main/java/com/example/tpmsscanner/MainActivity.kt',
    label: 'MainActivity.kt',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'მთავარი Activity, BLE ნებართვების მოთხოვნა და UI მდგომარეობის მართვა',
    content: mainActivityKt,
  },
  {
    path: 'android/app/src/main/java/com/example/tpmsscanner/PermissionsManager.java',
    label: 'PermissionsManager.java',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'ერთიანი Android 11/12/13–15 ნებართვების მენეჯერი და პარამეტრების გახსნა',
    content: permissionsManagerJava,
  },
  {
    path: 'android/app/src/main/java/com/example/tpmsscanner/TpmsPermissionsPlugin.java',
    label: 'TpmsPermissionsPlugin.java',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'Capacitor 9 ნებართვების პლაგინი checkPermissions/requestPermissions მეთოდებით',
    content: permissionsPluginJava,
  },
  {
    path: 'android/app/src/main/java/com/example/tpmsscanner/UpdateReceiver.java',
    label: 'UpdateReceiver.java',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'APK განახლების (MY_PACKAGE_REPLACED) შემდეგ ავტომატური გახსნა და Android 14/15 შეტყობინება',
    content: updateReceiverJava,
  },
  {
    path: 'app/src/main/java/com/example/tpmsscanner/BleTpmsScanner.kt',
    label: 'BleTpmsScanner.kt',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'Low-latency BLE სკანერი RSSI მიახლოების ზღვრით და Manufacturer HEX წამკითხველით',
    content: bleTpmsScannerKt,
  },
  {
    path: 'app/src/main/java/com/example/tpmsscanner/ui/TpmsScreen.kt',
    label: 'ui/TpmsScreen.kt',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'Jetpack Compose ინტერფეისი მანქანის სქემით, 4 საბურავის ბარათით და RSSI სლაიდერით',
    content: tpmsScreenKt,
  },
  {
    path: 'app/src/main/java/com/example/tpmsscanner/TpmsModels.kt',
    label: 'TpmsModels.kt',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'TirePosition (FL/FR/RL/RR) და TireSensorData მონაცემთა მოდელები',
    content: tpmsModelsKt,
  },
  {
    path: 'app/src/main/java/com/example/tpmsscanner/TpmsStorage.kt',
    label: 'TpmsStorage.kt',
    language: 'kotlin',
    group: 'Kotlin წყარო',
    description: 'დაწყვილებული სენსორების ლოკალური შენახვა SharedPreferences-ში (JSON)',
    content: tpmsStorageKt,
  },
  {
    path: 'app/src/main/AndroidManifest.xml',
    label: 'AndroidManifest.xml',
    language: 'xml',
    group: 'Android კონფიგურაცია',
    description: 'Android 11 და Android 12+ Bluetooth/BLE ნებართვები და აპლიკაციის მანიფესტი',
    content: androidManifest,
  },
  {
    path: 'app/build.gradle.kts',
    label: 'app/build.gradle.kts',
    language: 'gradle',
    group: 'Android კონფიგურაცია',
    description: 'მოდულის დამოკიდებულებები: Jetpack Compose BOM, Material 3, SDK 35',
    content: appBuildGradle,
  },
  {
    path: '.github/workflows/build-apk.yml',
    label: 'build-apk.yml',
    language: 'yaml',
    group: 'CI / Gradle',
    description: 'GitHub Actions ავტომატური Debug APK აწყობა და არტეფაქტის ატვირთვა',
    content: buildApkYml,
  },
  {
    path: 'build.gradle.kts',
    label: 'build.gradle.kts',
    language: 'gradle',
    group: 'CI / Gradle',
    description: 'ძირითადი Gradle პლაგინების ვერსიები (AGP 8.7.2, Kotlin 2.0.21)',
    content: rootBuildGradle,
  },
  {
    path: 'settings.gradle.kts',
    label: 'settings.gradle.kts',
    language: 'gradle',
    group: 'CI / Gradle',
    description: 'Gradle რეპოზიტორიები და :app მოდულის რეგისტრაცია',
    content: settingsGradle,
  },
  {
    path: 'gradle.properties',
    label: 'gradle.properties',
    language: 'properties',
    group: 'CI / Gradle',
    description: 'JVM მეხსიერების და AndroidX კონფიგურაცია',
    content: gradleProps,
  },
];

const README_KA = `# TPMS BLE სკანერი (Android Studio — Kotlin + Jetpack Compose)

## აწყობა Android Studio-ში
1. გახსენით ეს საქაღალდე Android Studio-ში (File -> Open).
2. დაელოდეთ Gradle სინქრონიზაციას (JDK 17).
3. გაუშვით რეალურ Android მოწყობილობაზე BLE მხარდაჭერით.

## ავტომატური APK აწყობა GitHub Actions-ით
1. ატვირთეთ პროექტი GitHub რეპოზიტორიაში (\`main\` ბრენჩზე).
2. გახსენით **Actions -> Build Android APK -> Run workflow**.
3. გადმოწერეთ მზა არტეფაქტი **tpms-scanner-apk** (\`app-debug.apk\`).
`;

export function downloadAndroidProjectZip(): void {
  const entries = [
    ...ANDROID_PROJECT_FILES.map((file) => ({
      path: file.path,
      content: file.content,
    })),
    {
      path: 'README.md',
      content: README_KA,
    },
  ];
  triggerZipDownload(entries, 'tpms-ble-scanner-android.zip');
}
