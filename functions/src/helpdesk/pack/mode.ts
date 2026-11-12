/**
 * The running mode per event, kept in worker memory like the pack (HDP-11 section 4). Checked
 * against helpdesk.runtime_modes at most every 30 seconds, so a switch during an incident reaches
 * every worker within that window without a pack build (HDP-23 playbooks P4 and P6).
 *
 * If the database cannot be reached, the last known mode stays in use: an outage never quietly
 * re-opens a Help Desk the on-call team has restricted, and never restricts one that was normal.
 */
import type { HelpdeskMode } from '@isf/shared/src/helpdesk/modes';
import { LIMITS } from '../config';
import type { HelpdeskPorts } from '../types';

interface Entry {
  mode: HelpdeskMode;
  checkedAt: number;
  refreshing: Promise<void> | null;
}

export class ModeCache {
  private readonly entries = new Map<string, Entry>();

  constructor(
    private readonly ports: Pick<HelpdeskPorts, 'activeMode'>,
    private readonly clock: () => number = Date.now,
  ) {}

  async get(eventId: string): Promise<HelpdeskMode> {
    let entry = this.entries.get(eventId);
    if (!entry) {
      entry = { mode: 'normal', checkedAt: Number.NEGATIVE_INFINITY, refreshing: null };
      this.entries.set(eventId, entry);
      // The first request waits: a worker must not answer normally while the mode is restricted.
      await this.refresh(eventId, entry);
      return entry.mode;
    }
    if (this.clock() - entry.checkedAt >= LIMITS.packCheckMs) {
      // Waited for, unlike the pack: a request answered with a stale mode is one answer the
      // on-call team meant to stop. One read per worker per 30 seconds, shared by concurrent calls.
      entry.refreshing ??= this.refresh(eventId, entry).finally(() => {
        entry.refreshing = null;
      });
      await entry.refreshing;
    }
    return entry.mode;
  }

  private async refresh(eventId: string, entry: Entry): Promise<void> {
    entry.checkedAt = this.clock();
    try {
      entry.mode = await this.ports.activeMode(eventId);
    } catch {
      // Keep the last known mode; the pack cache already reports DB_UNREACHABLE for this worker.
    }
  }
}
