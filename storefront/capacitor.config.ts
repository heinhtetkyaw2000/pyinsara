import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.pyinsara.app',
  appName: 'Pyinsara',
  webDir: 'out',
  server: {
    url: 'https://pyinsara.vercel.app',
    cleartext: false,
    allowNavigation: ['pyinsara.vercel.app']
  }
};

export default config;
