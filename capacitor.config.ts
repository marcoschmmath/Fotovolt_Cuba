import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.fotovolt.cuba',
  appName: 'Fotovolt Cuba',
  webDir: 'dist-android',
  server: {
    androidScheme: 'https',
  },
};

export default config;
