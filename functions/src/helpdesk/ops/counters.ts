/**
 * Batched counters and failure rows (HD-19, HDP-21 section 2). Every stage result is counted in
 * memory and written every 10 seconds in one call, because Supabase caps function logs at 100 events
 * per 10 seconds. Failed requests leave one row each (no message text, no lookup results). If the
 * database is unreachable, counts are kept up to a limit and retried (FM-07).
 */
import { LIMITS } from '../config';
import type { CounterBatch, FailureRow, HelpdeskPorts } from '../types';

const minuteOf = (d: Date) => new Date(Math.floor(d.getTime() / 60_000) * 60_000).toISOString();
const hourOf = (d: Date) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000).toISOString();

function p95(samples: number[]): number | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)]!;
}

export class Counters {
  private stage = new Map<string, { row: CounterBatch['stage'][number]; samples: number[] }>();
  private answers = new Map<string, CounterBatch['answers'][number]>();
  private unmatched = new Map<string, CounterBatch['unmatched'][number]>();
  private feedback = new Map<string, CounterBatch['feedback'][number]>();
  private failures: FailureRow[] = [];
  private lastFlush: number;
  private flushing: Promise<void> | null = null;
  private okSeen = 0;
  /** Set while the last flush failed; startup and flush errors are the only log lines (HDP-21). */
  flushFailed = false;

  constructor(
    private readonly ports: Pick<HelpdeskPorts, 'addCounters' | 'recordFailures'>,
    private readonly clock: () => Date = () => new Date(),
    private readonly log: (message: string) => void = (m) => console.error(m),
  ) {
    this.lastFlush = this.clock().getTime();
  }

  private full = () => this.stage.size + this.answers.size + this.unmatched.size >= LIMITS.maxBufferedCounterKeys;

  count(eventId: string, stage: string, code: string, channel: string, level = '', latencyMs?: number): void {
    const minute = minuteOf(this.clock());
    const key = [eventId, minute, stage, code, channel, level].join('|');
    let e = this.stage.get(key);
    if (!e) {
      if (this.full()) return;
      e = { row: { eventId, minute, stage, code, channel, level, count: 0, p95Ms: null }, samples: [] };
      this.stage.set(key, e);
    }
    e.row.count++;
    if (latencyMs !== undefined && e.samples.length < 2000) e.samples.push(Math.round(latencyMs));
  }

  answer(eventId: string, answerId: string, level: string, channel: string, language: string): void {
    const hour = hourOf(this.clock());
    const key = [eventId, answerId, level, channel, language, hour].join('|');
    const e = this.answers.get(key);
    if (e) e.count++;
    else if (!this.full()) this.answers.set(key, { eventId, answerId, level, channel, language, hour, count: 1 });
  }

  miss(eventId: string, channel: string, topic: string): void {
    const hour = hourOf(this.clock());
    const key = [eventId, channel, topic, hour].join('|');
    const e = this.unmatched.get(key);
    if (e) e.count++;
    else if (!this.full()) this.unmatched.set(key, { eventId, channel, topic, hour, count: 1 });
  }

  feedbackGiven(eventId: string, answerId: string, reason: string): void {
    const hour = hourOf(this.clock());
    const key = [eventId, answerId, reason, hour].join('|');
    const e = this.feedback.get(key);
    if (e) e.count++;
    else this.feedback.set(key, { eventId, answerId, reason, hour, count: 1 });
  }

  fail(row: FailureRow): void {
    if (this.failures.length < LIMITS.maxBufferedFailures) this.failures.push(row);
  }

  /** 1 in N successful requests leaves a SAMPLE_OK row so a healthy trace can be followed. */
  ok(row: Omit<FailureRow, 'code'>): void {
    if (++this.okSeen % LIMITS.sampleOkEvery === 0) this.fail({ ...row, code: 'SAMPLE_OK' });
  }

  due(): boolean {
    return this.clock().getTime() - this.lastFlush >= LIMITS.counterFlushMs;
  }

  /** Write everything buffered. Safe to call often; concurrent calls share one write. */
  flush(): Promise<void> {
    this.flushing ??= this.write().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async write(): Promise<void> {
    this.lastFlush = this.clock().getTime();
    const stage = [...this.stage.values()];
    const batch: CounterBatch = {
      stage: stage.map((e) => ({ ...e.row, p95Ms: p95(e.samples) })),
      answers: [...this.answers.values()],
      unmatched: [...this.unmatched.values()],
      feedback: [...this.feedback.values()],
    };
    const failures = this.failures;
    this.stage = new Map();
    this.answers = new Map();
    this.unmatched = new Map();
    this.feedback = new Map();
    this.failures = [];
    try {
      if (failures.length) await this.ports.recordFailures(failures);
      if (batch.stage.length + batch.answers.length + batch.unmatched.length + batch.feedback.length) {
        await this.ports.addCounters(batch);
      }
      this.flushFailed = false;
    } catch (error) {
      if (!this.flushFailed)
        this.log(`helpdesk FLUSH_FAILED: ${error instanceof Error ? error.message : String(error)}`);
      this.flushFailed = true;
      this.restore(batch, failures);
    }
  }

  /** Put an unwritten batch back so the next flush retries it (within the limits). */
  private restore(batch: CounterBatch, failures: FailureRow[]): void {
    for (const r of batch.stage) {
      const key = [r.eventId, r.minute, r.stage, r.code, r.channel, r.level].join('|');
      const e = this.stage.get(key);
      if (e) e.row.count += r.count;
      else if (!this.full()) this.stage.set(key, { row: { ...r }, samples: [] });
    }
    for (const r of batch.answers)
      this.answers.set([r.eventId, r.answerId, r.level, r.channel, r.language, r.hour].join('|'), r);
    for (const r of batch.unmatched) this.unmatched.set([r.eventId, r.channel, r.topic, r.hour].join('|'), r);
    for (const r of batch.feedback) this.feedback.set([r.eventId, r.answerId, r.reason, r.hour].join('|'), r);
    this.failures = [...failures, ...this.failures].slice(0, LIMITS.maxBufferedFailures);
  }
}
