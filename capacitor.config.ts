import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.example.tpmsscanner',
  appName: 'TPMS BLE სკანერი',
  webDir: 'dist',
  plugins: {
    CapacitorUpdater: {
      // OTA განახლებებს მართავს src/services/updater.ts (GitHub Releases -> dist.zip)
      autoUpdate: false,
    },
  },
};

export default config;
