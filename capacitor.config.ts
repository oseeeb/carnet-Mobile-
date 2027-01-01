import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.carnetsante.mobile',
  appName: 'Carnet Santé',
  webDir: 'dist',
  loggingBehavior: 'debug',
  android: { minWebViewVersion: 84, backgroundColor: '#f4f7f5' },
  ios: { backgroundColor: '#f4f7f5', contentInset: 'never' },
};
export default config;
