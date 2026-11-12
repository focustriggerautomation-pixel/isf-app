import { createHash } from 'node:crypto';
import { isBreachedPassword } from './passwordCheck';

jest.mock('expo-crypto', () => ({
  CryptoDigestAlgorithm: { SHA1: 'SHA-1' },
  digestStringAsync: jest.fn(async (_alg: string, value: string) =>
    jest.requireActual<typeof import('node:crypto')>('node:crypto').createHash('sha1').update(value).digest('hex'),
  ),
}));

const sha1 = (v: string) => createHash('sha1').update(v).digest('hex').toUpperCase();

/** A stand-in for the range API that knows one breached password. */
function rangeApi(breached: string, seen: string[]) {
  return jest.fn(async (url: string) => {
    seen.push(url);
    const hash = sha1(breached);
    const body = url.endsWith(hash.slice(0, 5))
      ? `${'0'.repeat(35)}:0\r\n${hash.slice(5)}:42\r\n`
      : `${'F'.repeat(35)}:3\r\n`;
    return new Response(body, { status: 200 });
  }) as unknown as typeof fetch;
}

describe('leaked password check', () => {
  it('flags a breached password and sends only the 5-character hash prefix', async () => {
    const seen: string[] = [];
    expect(await isBreachedPassword('password123', rangeApi('password123', seen))).toBe(true);
    expect(seen).toEqual([`https://api.pwnedpasswords.com/range/${sha1('password123').slice(0, 5)}`]);
    expect(seen[0]).not.toContain(sha1('password123').slice(5));
  });

  it('accepts a password that is not in the list (padding rows count as zero)', async () => {
    expect(await isBreachedPassword('a-long unique Jathara phrase', rangeApi('password123', []))).toBe(false);
  });

  it('never blocks sign-up when the service is unreachable', async () => {
    const down = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;
    expect(await isBreachedPassword('password123', down)).toBe(false);
  });
});
