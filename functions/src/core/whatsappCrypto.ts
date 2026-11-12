/**
 * Encryption of WhatsApp takeover content on the backend side (AI Help Desk HQ-29). Same format as
 * the Help Desk module (`functions/src/helpdesk/adapters/whatsapp/secure.ts`): AES-GCM with
 * HELPDESK_WA_KEY, stored as base64(iv || ciphertext). Kept separate because ISFApp code and the
 * Help Desk module do not import each other; a test checks both sides read each other's values.
 */
let current: CryptoKey | null = null;

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** HELPDESK_WA_KEY (base64, 32 bytes). Without it the takeover operations refuse to run. */
export async function setWhatsAppKey(base64Key: string | null): Promise<void> {
  if (!base64Key) {
    current = null;
    return;
  }
  const raw = unb64(base64Key);
  if (raw.length !== 32) throw new Error('HELPDESK_WA_KEY must be 32 bytes, base64');
  current = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

export const whatsappKey = (): CryptoKey | null => current;

export async function encryptText(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(text)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return b64(out);
}

export async function decryptText(key: CryptoKey, value: string): Promise<string> {
  const raw = unb64(value);
  return new TextDecoder().decode(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.slice(0, 12) }, key, raw.slice(12)),
  );
}
