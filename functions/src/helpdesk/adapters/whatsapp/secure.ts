/**
 * WhatsApp data protection (HDP-18): numbers are stored only as keyed hashes; the full number and
 * message are kept encrypted (AES-GCM, HELPDESK_WA_KEY) only until they are answered or sent.
 */
import { hmacSha256Hex } from '../../pack/crypto';

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function importKey(base64Key: string): Promise<CryptoKey> {
  const raw = unb64(base64Key);
  if (raw.length !== 32) throw new Error('HELPDESK_WA_KEY must be 32 bytes, base64');
  return crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** base64(iv || ciphertext). */
export async function encrypt(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function decrypt(key: CryptoKey, value: string): Promise<string> {
  const raw = unb64(value);
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12));
  return new TextDecoder().decode(pt);
}

/** Keyed hash of a phone number (HELPDESK_NUMBER_SECRET); the same number always gives the same hash. */
export const numberHash = (secret: string, number: string) => hmacSha256Hex(secret, `wa:${number.replace(/\D/g, '')}`);

/** A one-time code is stored only as a keyed hash tied to the number (D-014f). */
export const otpHash = (secret: string, hash: string, code: string) => hmacSha256Hex(secret, `otp:${hash}:${code}`);

/** Uniform random 6-digit code. */
export function newCode(): string {
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0]! < limit) return String(buf[0]! % 1_000_000).padStart(6, '0');
  }
}
