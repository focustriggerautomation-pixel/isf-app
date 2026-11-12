/**
 * Offline cache for permitted, previously retrieved data (§12.1): published
 * schedule, venues, FAQs, announcements, and the user's own tasks and shifts.
 * Entries are JSON app models (never raw database rows). Sensitive
 * values (the QR pass token) go to the OS keystore via SecureStore. Everything
 * is cleared on sign-out.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const PREFIX = 'isf.cache.v1.';
const SECURE_KEYS_INDEX = `${PREFIX}secure-index`;

interface CacheEntry<T> {
  data: T;
  /** Epoch ms when the server last confirmed this data. */
  savedAt: number;
}

/** Cache scopes: `public` for event content, the uid for personal data. */
export const cacheKey = (scope: 'public' | string, name: string): string => `${PREFIX}${scope}.${name}`;

export async function readCache<T>(key: string): Promise<CacheEntry<T> | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as CacheEntry<T>) : null;
  } catch {
    return null;
  }
}

export async function writeCache<T>(key: string, data: T, savedAt: number = Date.now()): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify({ data, savedAt } satisfies CacheEntry<T>));
  } catch {
    // Cache is best-effort; a full disk must never break the screen.
  }
}

const secureKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');

/** Small sensitive values (≤ 2 KB) stored encrypted at rest. */
export async function writeSecure(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') return; // no secure storage on web: do not persist
  await SecureStore.setItemAsync(secureKey(key), value);
  const index = new Set(JSON.parse((await AsyncStorage.getItem(SECURE_KEYS_INDEX)) ?? '[]') as string[]);
  index.add(secureKey(key));
  await AsyncStorage.setItem(SECURE_KEYS_INDEX, JSON.stringify([...index]));
}

export async function readSecure(key: string): Promise<string | null> {
  if (Platform.OS === 'web') return null;
  try {
    return await SecureStore.getItemAsync(secureKey(key));
  } catch {
    return null;
  }
}

/** Remove all cached data (sign-out, account switch). */
export async function clearCache(): Promise<void> {
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(PREFIX));
  if (Platform.OS !== 'web') {
    const secureKeys = JSON.parse((await AsyncStorage.getItem(SECURE_KEYS_INDEX)) ?? '[]') as string[];
    await Promise.all(secureKeys.map((k) => SecureStore.deleteItemAsync(k).catch(() => {})));
  }
  if (keys.length) await AsyncStorage.multiRemove(keys);
}
