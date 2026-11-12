import { jest } from '@jest/globals';
import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

// Tests run the UI against the in-memory auth repository (set before any test module loads).
process.env.EXPO_PUBLIC_AUTH_MODE = 'mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);
jest.mock('@react-native-community/netinfo', () =>
  jest.requireActual('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

// Icon fonts are native assets; render a lightweight placeholder in tests.
jest.mock('@expo/vector-icons', () => {
  const { createElement } = jest.requireActual<typeof import('react')>('react');
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  const Icon = ({ name }: { name: string }) => createElement(View, { testID: `icon-${name}` });
  return { Ionicons: Icon };
});

// The app follows the sky by default (forest night after dusk in IST). Tests use the light palette
// at any hour, so no test depends on when it runs; appearance.test.tsx covers the sky mode itself.
// eslint-disable-next-line @typescript-eslint/no-require-imports
(require('./src/theme/appearance') as typeof import('./src/theme/appearance')).setAppearance('light');
