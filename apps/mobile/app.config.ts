import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Environment-driven app config. `APP_ENV=production` selects the production
 * bundle identifiers (the Supabase project comes from EXPO_PUBLIC_SUPABASE_*);
 * everything else is development.
 *
 * Push uses Expo's push service. On Android it delivers through FCM, which
 * needs the project's google-services.json (an EAS "file" environment
 * variable, never committed); without it the app still works and the in-app
 * inbox updates live — only background pushes are off.
 */
const IS_PROD = process.env.APP_ENV === 'production' || process.env.EXPO_PUBLIC_APP_ENV === 'production';
const suffix = IS_PROD ? '' : '.dev';
const googleServicesJson = process.env.GOOGLE_SERVICES_JSON;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: IS_PROD ? 'ISF' : 'ISF (Dev)',
  owner: 'focus-trigger-automation',
  slug: 'isf-app',
  scheme: 'isfjathara',
  version: '0.1.1',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  ios: {
    bundleIdentifier: `org.isf.startupjathara${suffix}`,
    supportsTablet: true,
    infoPlist: {
      NSCameraUsageDescription: 'The camera is used by registration desk staff to scan visitor QR passes.',
      NSPhotoLibraryUsageDescription: 'Attach photos as evidence when completing an assigned task.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: `org.isf.startupjathara${suffix}`,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#ffffff',
    },
    ...(googleServicesJson ? { googleServicesFile: googleServicesJson } : {}),
    permissions: ['CAMERA', 'POST_NOTIFICATIONS'],
    blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'],
  },
  web: {
    favicon: './assets/favicon.png',
    bundler: 'metro',
  },
  plugins: [
    'expo-router',
    'expo-secure-store',
    ['expo-splash-screen', { image: './assets/splash.png', imageWidth: 240, backgroundColor: '#ffffff' }],
    [
      'expo-camera',
      {
        cameraPermission: 'The camera is used by registration desk staff to scan visitor QR passes.',
        recordAudioAndroid: false,
      },
    ],
    ['expo-image-picker', { photosPermission: 'Attach photos as evidence when completing an assigned task.' }],
    ['expo-notifications', { color: '#214B3A' }],
    './plugins/withHardwareFeatures',
  ],
  experiments: {
    typedRoutes: false,
  },
  extra: {
    appEnv: IS_PROD ? 'production' : 'development',
    eas: { projectId: process.env.EAS_PROJECT_ID ?? '2e536e66-183b-4953-bb28-e1d703af3f87' },
  },
});
