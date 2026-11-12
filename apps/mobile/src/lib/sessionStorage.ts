/**
 * Where Supabase keeps the signed-in session (access and refresh tokens).
 * On phones it lives in the OS keystore (SecureStore), encrypted at rest,
 * instead of plain app storage. SecureStore values should stay under 2 KB and
 * a session is larger, so it is stored in chunks. The web has no keystore and
 * keeps using local storage.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/** Characters per chunk: even all 3-byte UTF-8 characters stay under 2 KB. */
const CHUNK_CHARS = 600;

const safeKey = (key: string) => key.replace(/[^A-Za-z0-9._-]/g, '_');
const countKey = (key: string) => `${safeKey(key)}.chunks`;
const chunkKey = (key: string, i: number) => `${safeKey(key)}.${i}`;

async function chunkCount(key: string): Promise<number> {
  return Number(await SecureStore.getItemAsync(countKey(key))) || 0;
}

async function readChunks(key: string): Promise<string | null> {
  const count = await chunkCount(key);
  if (!count) return null;
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.getItemAsync(chunkKey(key, i))));
  return parts.some((p) => p === null) ? null : parts.join('');
}

async function removeChunks(key: string): Promise<void> {
  const count = await chunkCount(key);
  await SecureStore.deleteItemAsync(countKey(key));
  await Promise.all(Array.from({ length: count }, (_, i) => SecureStore.deleteItemAsync(chunkKey(key, i))));
}

async function writeChunks(key: string, value: string): Promise<void> {
  await removeChunks(key);
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += CHUNK_CHARS) parts.push(value.slice(i, i + CHUNK_CHARS));
  if (parts.length === 0) parts.push('');
  await Promise.all(parts.map((p, i) => SecureStore.setItemAsync(chunkKey(key, i), p)));
  // The count goes last: a write cut short reads as "signed out", never as a corrupt session.
  await SecureStore.setItemAsync(countKey(key), String(parts.length));
}

/** Supabase auth storage backed by the OS keystore. */
export const secureSessionStorage = {
  async getItem(key: string): Promise<string | null> {
    const value = await readChunks(key);
    if (value !== null) return value;
    // A session saved in plain storage by an earlier version moves across once.
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      await writeChunks(key, legacy);
      await AsyncStorage.removeItem(key);
    }
    return legacy;
  },
  setItem: writeChunks,
  async removeItem(key: string): Promise<void> {
    await removeChunks(key);
    await AsyncStorage.removeItem(key);
  },
};

export const sessionStorage = Platform.OS === 'web' ? AsyncStorage : secureSessionStorage;
