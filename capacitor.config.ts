import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.trakarta.app',
  appName: 'Trakarta',
  webDir: 'dist',
  server: {
    // Live OTA updates directly from Cloudflare Pages (with offline SW cache fallback!)
    url: 'https://trakarta.pages.dev',
    cleartext: false,
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#F7F8FA',
    webContentsDebuggingEnabled: false,
  },
};

export default config;
