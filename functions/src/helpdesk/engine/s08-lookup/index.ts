/**
 * S8 lookup (HDP-07 L3, HDP-06 section 8). Calls helpdesk_api.lookup() with the user's own token
 * (1.5 s timeout, one retry) and fills the approved answer template with the returned fields.
 * A breaker stops calling for 30 s after repeated failures, so public answers stay fast (FM-03).
 * Results are never stored or logged.
 */
import type { LookupKind } from '@isf/shared/src/helpdesk/pack';
import { LIMITS } from '../../config';
import type { HelpdeskPorts, LookupResult } from '../../types';

export type LookupOutcome =
  | { kind: 'ok'; result: LookupResult }
  | { kind: 'denied' }
  | { kind: 'failed'; code: 'LOOKUP_TIMEOUT' | 'LOOKUP_ERROR' };

function timeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('LOOKUP_TIMEOUT')), ms);
  });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

export class LookupBreaker {
  private failures = 0;
  private openUntil = 0;

  constructor(private readonly clock: () => number = Date.now) {}

  isOpen(): boolean {
    return this.clock() < this.openUntil;
  }

  async call(
    ports: Pick<HelpdeskPorts, 'lookup'>,
    token: string,
    kind: LookupKind,
    eventId: string,
  ): Promise<LookupOutcome> {
    if (this.isOpen()) return { kind: 'failed', code: 'LOOKUP_ERROR' };
    let lastCode: 'LOOKUP_TIMEOUT' | 'LOOKUP_ERROR' = 'LOOKUP_ERROR';
    for (let attempt = 0; attempt <= LIMITS.lookupRetries; attempt++) {
      try {
        const result = await timeout(ports.lookup(token, kind, eventId), LIMITS.lookupTimeoutMs);
        this.failures = 0;
        if (result.status === 'ok') return { kind: 'ok', result };
        if (result.status === 'not_permitted') return { kind: 'denied' };
        lastCode = 'LOOKUP_ERROR';
      } catch (error) {
        lastCode = error instanceof Error && error.message === 'LOOKUP_TIMEOUT' ? 'LOOKUP_TIMEOUT' : 'LOOKUP_ERROR';
      }
    }
    if (++this.failures >= LIMITS.breakerFailures) {
      this.openUntil = this.clock() + LIMITS.breakerOpenMs;
      this.failures = 0;
    }
    return { kind: 'failed', code: lastCode };
  }
}

const show = (v: unknown): string => {
  if (v == null) return '';
  if (Array.isArray(v))
    return v.map((x) => (x && typeof x === 'object' ? Object.values(x).map(show).join(' · ') : show(x))).join('\n');
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'object') return Object.values(v).map(show).join(' · ');
  return String(v);
};

/** Fill `{field}` placeholders in an approved template; unknown placeholders are removed. */
export function fillTemplate(template: string, fields: Record<string, unknown>): { text: string; values: string[] } {
  const values: string[] = [];
  const text = template.replace(/\{([A-Za-z0-9_]+)\}/g, (_, key: string) => {
    const v = show(fields[key]);
    if (v) values.push(...v.split(/\n| · /).filter(Boolean));
    return v;
  });
  return { text: text.replace(/[ \t]+/g, ' ').trim(), values };
}
