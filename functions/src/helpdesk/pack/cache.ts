/**
 * The active pack per event, kept in worker memory (HDP-06 section 3). Checked against
 * helpdesk.active_packs at most every 30 seconds; a new version is downloaded once and verified
 * (P1, P3, P4). If anything fails, the last good pack stays in use (FM-01, FM-08).
 */
import { LIMITS } from '../config';
import type { HelpdeskPorts, LoadedPack } from '../types';
import { validatePack } from './validate';

interface Entry {
  pack: LoadedPack | null;
  /** The pack is the public-only copy from the static host (HT-O04); a full pack replaces it. */
  fromFallback: boolean;
  checkedAt: number;
  refreshing: Promise<void> | null;
}

/** Reads the public-only pack copy for an event from the static host (HELPDESK_FALLBACK_PACK_URL). */
export type FallbackPackReader = (eventId: string) => Promise<string>;

export interface PackProblem {
  eventId: string;
  stage: string;
  code: string;
  packVersion: number | null;
}

export class PackCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly ports: Pick<HelpdeskPorts, 'activeRelease' | 'readPack'>,
    private readonly secret: string,
    private readonly onProblem: (p: PackProblem) => void,
    private readonly clock: () => number = Date.now,
    private readonly fallback?: FallbackPackReader,
  ) {}

  /** The pack to answer from, or null when the event has never had a good pack in this worker. */
  async get(eventId: string): Promise<LoadedPack | null> {
    let entry = this.entries.get(eventId);
    if (!entry) {
      entry = { pack: null, fromFallback: false, checkedAt: Number.NEGATIVE_INFINITY, refreshing: null };
      this.entries.set(eventId, entry);
    }
    if (this.clock() - entry.checkedAt >= LIMITS.packCheckMs) {
      // One refresh at a time; concurrent requests wait for it only when there is no pack yet.
      entry.refreshing ??= this.refresh(eventId, entry).finally(() => {
        entry.refreshing = null;
      });
      if (!entry.pack) await entry.refreshing;
    }
    return entry.pack;
  }

  /** Version currently held for the event (health and scan). */
  held(eventId: string): LoadedPack | null {
    return this.entries.get(eventId)?.pack ?? null;
  }

  private async refresh(eventId: string, entry: Entry): Promise<void> {
    entry.checkedAt = this.clock();
    let active: { packVersion: number; path: string } | null;
    try {
      active = await this.ports.activeRelease(eventId);
    } catch {
      this.onProblem({ eventId, stage: 'PL', code: 'DB_UNREACHABLE', packVersion: entry.pack?.packVersion ?? null });
      await this.useFallback(eventId, entry);
      return;
    }
    if (!active || (active.packVersion === entry.pack?.packVersion && !entry.fromFallback)) return;
    let raw: string;
    try {
      raw = await this.ports.readPack(active.path);
    } catch {
      this.onProblem({ eventId, stage: 'PL', code: 'STORAGE_UNREACHABLE', packVersion: active.packVersion });
      await this.useFallback(eventId, entry);
      return;
    }
    const check = await validatePack(raw, { secret: this.secret, eventId });
    if (!check.ok) {
      this.onProblem({ eventId, stage: check.stage, code: check.code, packVersion: active.packVersion });
      return;
    }
    entry.pack = check.pack;
    entry.fromFallback = false;
  }

  /**
   * HT-O04: a worker with no pack and no database (a new worker during an outage) loads the
   * public-only copy from the static host. It never replaces a pack the worker already holds.
   */
  private async useFallback(eventId: string, entry: Entry): Promise<void> {
    if (entry.pack || !this.fallback) return;
    let raw: string;
    try {
      raw = await this.fallback(eventId);
    } catch {
      this.onProblem({ eventId, stage: 'PL', code: 'FALLBACK_UNREACHABLE', packVersion: null });
      return;
    }
    const check = await validatePack(raw, { secret: this.secret, eventId, scope: 'public' });
    if (!check.ok) {
      this.onProblem({ eventId, stage: check.stage, code: check.code, packVersion: null });
      return;
    }
    entry.pack = check.pack;
    entry.fromFallback = true;
    this.onProblem({ eventId, stage: 'PL', code: 'PACK_FALLBACK_IN_USE', packVersion: check.pack.packVersion });
  }
}
