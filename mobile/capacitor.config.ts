// Legacy Capacitor tooling only. The Android project owns its assets and
// navigation policy. Build it with Gradle (see README.md), without cap sync.
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.amagi.codebox',
  appName: 'Amagi CodeBox Mobile',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
