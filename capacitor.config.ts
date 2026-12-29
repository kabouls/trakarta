import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.trakarta.app',
  appName: 'Trakarta',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#F7F8FA',
    webContentsDebuggingEnabled: false,
  },
};

export default config;
