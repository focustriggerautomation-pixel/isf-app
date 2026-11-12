/**
 * Help Desk limits and thresholds. All are **Proposed** (HDP-07 section 7): in production they are
 * protected settings, so a pack's `protectedSettings` may override them once the two-approver
 * settings record exists (D-015a(5)). Nothing here is event content.
 */
export const LIMITS = {
  /** G-IN-01 */
  maxMessageChars: 1000,
  /** Workers re-check the active pack at most this often (HDP-06 section 3). */
  packCheckMs: 30_000,
  /** Counters are written in batches (HD-19, HDP-21 section 2). */
  counterFlushMs: 10_000,
  /** Keep at most this many counter keys in memory while the database is unreachable (FM-07). */
  maxBufferedCounterKeys: 5000,
  maxBufferedFailures: 2000,
  /** 1 in N successful requests leaves a SAMPLE_OK row (HDP-21 section 2). */
  sampleOkEvery: 1000,
  /** Lookup function: 1.5 s timeout, one retry (HDP-06 section 8). */
  lookupTimeoutMs: 1500,
  lookupRetries: 1,
  /** Breaker opens after this many consecutive lookup failures, for 30 s (FM-03). */
  breakerFailures: 5,
  breakerOpenMs: 30_000,
  /** Human route offered after two unanswered questions (D-015a). */
  missesBeforeHandover: 2,
  /** Per-identity requests per minute, per worker (G-IN-02). */
  ratePerMinute: 30,
} as const;

export const THRESHOLDS = {
  /** L1: accept above this similarity, at least `l1Margin` ahead of the next answer (HDP-07). */
  l1Accept: 0.85,
  l1Margin: 0.1,
  /** L1: below accept but above this, offer the close answers as choices instead of guessing. */
  l1Choose: 0.6,
  /** L2: share of the question's words that a passage must cover, and its lead over the next. */
  l2Accept: 0.6,
  l2Margin: 0.15,
  /** L2: below accept but above this, offer the top 3 titles as choices. */
  l2Choose: 0.34,
} as const;

export type Thresholds = { -readonly [K in keyof typeof THRESHOLDS]: number };

/** Thresholds for a pack: the defaults, overridden by approved protected settings in the pack. */
export function thresholdsFor(protectedSettings: Record<string, unknown>): Thresholds {
  const out: Thresholds = { ...THRESHOLDS };
  const given = protectedSettings.thresholds;
  if (given && typeof given === 'object') {
    for (const k of Object.keys(out) as (keyof Thresholds)[]) {
      const v = (given as Record<string, unknown>)[k];
      if (typeof v === 'number' && v >= 0 && v <= 1) out[k] = v;
    }
  }
  return out;
}
