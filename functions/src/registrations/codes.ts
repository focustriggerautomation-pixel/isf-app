const CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** Uniform random integer below `max` (rejection sampling, Web Crypto). */
function randomBelow(max: number): number {
  const limit = Math.floor(256 / max) * max;
  const byte = new Uint8Array(1);
  for (;;) {
    crypto.getRandomValues(byte);
    if (byte[0]! < limit) return byte[0]! % max;
  }
}

/** Human-friendly, non-sequential reference (`ISF26-` + 8 Crockford base32 chars ≈ 10^12 values). */
export function newReferenceCode(): string {
  let out = '';
  for (let i = 0; i < 8; i++) out += CROCKFORD[randomBelow(CROCKFORD.length)];
  return `ISF26-${out}`;
}

const base64url = (bytes: Uint8Array): string =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

/** Opaque QR pass token: 32 random bytes, base64url (§8.3). Contains no personal data. */
export function newPassToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Lookups use the token's hash so the stored lookup value is never a usable token. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
