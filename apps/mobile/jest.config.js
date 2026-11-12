/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // Required so Reanimated's and Worklets' web-only modules load in Jest instead of their
  // `.native.ts` variants, which call into native modules that don't exist in the test runtime.
  resolver: require.resolve('react-native-reanimated/jest/resolver'),
  setupFiles: ['./jest.setup.ts'],
  // A cold CI runner transforms the app's dependency graph on first use; 5 s is too tight for that.
  testTimeout: 20_000,
  testMatch: ['<rootDir>/src/**/*.test.ts', '<rootDir>/src/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native/.*|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@sentry/react-native|native-base|standard-navigation|react-native-svg|react-native-qrcode-svg|@supabase/.*|@isf/.*))',
  ],
};
