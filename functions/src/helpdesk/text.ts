/** Text normalisation and similarity used by the matcher, search and guards. */

/** G-IN-01: remove control characters, keep ordinary whitespace, trim. */
export const stripControl = (text: string): string =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();

/** Lower case, letters and digits only, single spaces (HDP-07 L1). Apostrophes are dropped. */
export const normalise = (text: string): string =>
  text
    .toLowerCase()
    .normalize('NFKC')
    .replace(/['’`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export const words = (text: string): string[] => normalise(text).split(' ').filter(Boolean);

function trigrams(s: string): Map<string, number> {
  const padded = `  ${s} `;
  const out = new Map<string, number>();
  for (let i = 0; i < padded.length - 2; i++) {
    const g = padded.slice(i, i + 3);
    out.set(g, (out.get(g) ?? 0) + 1);
  }
  return out;
}

/**
 * Character-trigram Dice similarity of two normalised strings, 0 to 1. Tolerates misspellings
 * ("lunh time" ≈ "lunch time") without any language model.
 */
export function similarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ta = trigrams(a);
  const tb = trigrams(b);
  let shared = 0;
  let total = 0;
  for (const [g, n] of ta) {
    shared += Math.min(n, tb.get(g) ?? 0);
    total += n;
  }
  for (const n of tb.values()) total += n;
  return total === 0 ? 0 : (2 * shared) / total;
}

/** Common English words that carry no topic (search only; the matcher compares whole phrases). */
export const STOP_WORDS = new Set(
  'a an and are as at be by can could do does did for from get go going got has have how i if in is it its me my of on or our so than that the their there they this to us was we were what when where which who why will with would you your'.split(
    ' ',
  ),
);

/** Very light English stemming so "buses" finds "bus" and "trains" finds "train". */
export const stem = (w: string): string =>
  w.length > 4 && w.endsWith('ies')
    ? `${w.slice(0, -3)}y`
    : w.length > 4 && /(s|x|z|ch|sh)es$/.test(w)
      ? w.slice(0, -2)
      : w.length > 3 && w.endsWith('s') && !w.endsWith('ss')
        ? w.slice(0, -1)
        : w;

/** Whether `phrase` occurs in `text` as whole words (both normalised). */
export const containsPhrase = (text: string, phrase: string): boolean =>
  !!phrase && ` ${text} `.includes(` ${phrase} `);
