import AsyncStorage from '@react-native-async-storage/async-storage';
import { secureSessionStorage } from './sessionStorage';

const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (k: string) => mockStore.get(k) ?? null),
  setItemAsync: jest.fn(async (k: string, v: string) => {
    if (!/^[A-Za-z0-9._-]+$/.test(k)) throw new Error(`invalid SecureStore key ${k}`);
    if (new TextEncoder().encode(v).length > 2048) throw new Error('value over 2 KB');
    mockStore.set(k, v);
  }),
  deleteItemAsync: jest.fn(async (k: string) => void mockStore.delete(k)),
}));

const KEY = 'sb-abcdef-auth-token';
// A realistic session: long tokens plus a non-ASCII display name.
const session = JSON.stringify({
  access_token: 'a'.repeat(1200),
  refresh_token: 'r'.repeat(40),
  user: { user_metadata: { display_name: 'ଓଡ଼ିଆ ସ୍ୱେଚ୍ଛାସେବୀ '.repeat(40) } },
});

beforeEach(async () => {
  mockStore.clear();
  await AsyncStorage.clear();
});

describe('secure session storage', () => {
  it('keeps the session in the keystore, never in plain storage', async () => {
    await secureSessionStorage.setItem(KEY, session);
    expect(await secureSessionStorage.getItem(KEY)).toBe(session);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    expect([...mockStore.values()].join('')).toContain('access_token');
  });

  it('replaces a longer session with a shorter one cleanly', async () => {
    await secureSessionStorage.setItem(KEY, session);
    await secureSessionStorage.setItem(KEY, '{"short":true}');
    expect(await secureSessionStorage.getItem(KEY)).toBe('{"short":true}');
    expect(mockStore.size).toBe(2); // one chunk + its count
  });

  it('moves a session saved by an earlier version out of plain storage', async () => {
    await AsyncStorage.setItem(KEY, session);
    expect(await secureSessionStorage.getItem(KEY)).toBe(session);
    expect(await AsyncStorage.getItem(KEY)).toBeNull();
    expect(await secureSessionStorage.getItem(KEY)).toBe(session);
  });

  it('signs out completely', async () => {
    await secureSessionStorage.setItem(KEY, session);
    await secureSessionStorage.removeItem(KEY);
    expect(await secureSessionStorage.getItem(KEY)).toBeNull();
    expect(mockStore.size).toBe(0);
  });
});
