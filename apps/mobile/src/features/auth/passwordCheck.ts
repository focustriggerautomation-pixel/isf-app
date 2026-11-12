/**
 * Leaked-password check (the same Have I Been Pwned range API Supabase uses on
 * paid plans). k-anonymity: only the first 5 characters of the password's
 * SHA-1 leave the device, and the match happens here. If the service cannot
 * be reached, the password is allowed: it must never block signing up.
 */
import * as Crypto from 'expo-crypto';
import { AppError } from '@/lib/errors';

const RANGE_API = 'https://api.pwnedpasswords.com/range/';

export async function isBreachedPassword(password: string, fetchFn: typeof fetch = fetch): Promise<boolean> {
  try {
    const hash = (await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA1, password)).toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    // Padding hides from observers how many matches the prefix has.
    const res = await fetchFn(RANGE_API + prefix, { headers: { 'Add-Padding': 'true' } });
    if (!res.ok) return false;
    return (await res.text()).split('\n').some((line) => {
      const [candidate, count] = line.trim().split(':');
      return candidate === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

export const breachedPasswordError = () =>
  new AppError(
    'This password has appeared in a known data breach, so it is easy to guess. Choose a different one.',
    'auth/breached-password',
  );
