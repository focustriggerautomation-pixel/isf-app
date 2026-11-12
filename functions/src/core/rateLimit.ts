/**
 * In-memory count of failed attempts per client within a sliding window.
 * It lives in one Edge Function instance, so it caps what a single caller
 * can do through that instance; it is a brake, not an accounting system.
 */
export class FailureLimiter {
  private readonly failures = new Map<string, number[]>();

  constructor(private readonly options: { limit: number; windowMs: number; now?: () => number }) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  private recent(client: string): number[] {
    const since = this.now() - this.options.windowMs;
    const kept = (this.failures.get(client) ?? []).filter((t) => t > since);
    if (kept.length) this.failures.set(client, kept);
    else this.failures.delete(client);
    return kept;
  }

  /** True once `client` has used up its failures for the window. */
  isBlocked(client: string): boolean {
    return this.recent(client).length >= this.options.limit;
  }

  recordFailure(client: string): void {
    // Bound memory under a flood of distinct clients: forget the oldest.
    if (this.failures.size >= 10_000 && !this.failures.has(client)) {
      const oldest = this.failures.keys().next().value;
      if (oldest !== undefined) this.failures.delete(oldest);
    }
    this.failures.set(client, [...this.recent(client), this.now()]);
  }

  /** Seconds until `client` may try again. */
  retryAfterSeconds(client: string): number {
    const first = this.recent(client)[0];
    return first === undefined ? 0 : Math.max(1, Math.ceil((first + this.options.windowMs - this.now()) / 1000));
  }
}

/** The calling client's address as forwarded by the Supabase gateway. */
export const clientAddress = (req: Request): string =>
  req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
