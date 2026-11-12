/**
 * Activation of ready releases (HDP-06 sections 3 and 7). For each event, the newest `ready` release
 * is downloaded and checked P1 to P6; on success it becomes active (P7), older ready ones are
 * superseded. A failing release is rejected with its code and the last good pack stays active
 * (FM-01). Run by the database webhook on every new release and by pg_cron every minute (FM-02).
 *
 * Runs may overlap. The database decides (helpdesk.activate_release): one activation per event at
 * a time, and the active version only increases, so a run that picked an older release supersedes it
 * instead of replacing a newer active pack.
 */
import { validatePack } from '../pack/validate';
import type { OpsPorts } from '../types';
import { runGolden, SECURITY_GOLDEN } from './golden';

export interface ActivationResult {
  eventId: string;
  packVersion: number;
  /** `superseded`: an equal or newer version was already active, so this one was set aside. */
  result: 'activated' | 'superseded' | 'rejected' | 'retry' | 'stale' | 'skipped';
  code?: string;
  detail?: string;
}

const STALE_MS = 2 * 60_000;

export async function activateReady(
  ports: OpsPorts,
  opts: { secret: string; production: boolean; now?: () => Date },
): Promise<ActivationResult[]> {
  const now = opts.now ?? (() => new Date());
  const ready = await ports.releases(null, 'ready');
  const byEvent = new Map<string, typeof ready>();
  for (const r of ready) byEvent.set(r.eventId, [...(byEvent.get(r.eventId) ?? []), r]);

  const out: ActivationResult[] = [];
  for (const [eventId, list] of byEvent) {
    list.sort((a, b) => b.packVersion - a.packVersion);
    const [newest, ...older] = list;
    if (!newest) continue;
    const fail = async (code: string, detail: string, reject: boolean) => {
      await ports.recordFailures([
        { traceId: crypto.randomUUID(), eventId, channel: 'ops', stage: 'P', code, packVersion: newest.packVersion },
      ]);
      if (reject) await ports.reject(eventId, newest.packVersion, code, detail.slice(0, 2000));
      const stale = now().getTime() - Date.parse(newest.builtAt) > STALE_MS;
      out.push({
        eventId,
        packVersion: newest.packVersion,
        result: reject ? 'rejected' : stale ? 'stale' : 'retry',
        code,
        detail,
      });
    };

    const active = await ports.activeRelease(eventId);
    if (active && newest.packVersion <= active.packVersion) {
      // Not a failure: a newer pack is already active (another run got there first).
      for (const r of list) await ports.supersede(eventId, r.packVersion);
      out.push({ eventId, packVersion: newest.packVersion, result: 'superseded' });
      continue;
    }
    let raw: string;
    try {
      raw = await ports.readPack(newest.path);
    } catch (error) {
      // Not the release's fault: leave it ready so the next minute retries; PACK_STALE after 2 minutes.
      const stale = now().getTime() - Date.parse(newest.builtAt) > STALE_MS;
      await fail(
        stale ? 'PACK_STALE' : 'STORAGE_UNREACHABLE',
        error instanceof Error ? error.message : String(error),
        false,
      );
      continue;
    }
    const check = await validatePack(raw, {
      secret: opts.secret,
      eventId,
      production: opts.production,
      rules: true,
    });
    if (!check.ok) {
      await fail(check.code, `${check.stage}: ${check.detail}`, true);
      continue;
    }

    // P6: the security set always; the event's own golden set (required in production, HDP-15).
    const eventGolden = await ports.goldenQuestions(eventId);
    if (opts.production && eventGolden.length === 0) {
      await fail('PACK_GOLDEN_FAILED', 'P6: no golden questions for this event', true);
      continue;
    }
    const golden = await runGolden(check.pack, [...SECURITY_GOLDEN, ...eventGolden]);
    if (golden.failed.length) {
      const list2 = golden.failed.map((f) => `${f.id} (expected ${f.expected}, got ${f.got})`).join('; ');
      await fail('PACK_GOLDEN_FAILED', `P6: ${golden.failed.length} of ${golden.total} failed: ${list2}`, true);
      continue;
    }

    // P7: the database refuses to move the active version backwards.
    const outcome = await ports.activate(eventId, newest.packVersion);
    for (const o of older) await ports.supersede(eventId, o.packVersion);
    out.push({
      eventId,
      packVersion: newest.packVersion,
      result:
        outcome === 'activated' || outcome === 'already_active'
          ? 'activated'
          : outcome === 'not_newer'
            ? 'superseded'
            : 'skipped',
      ...(outcome === 'activated' ? {} : { code: outcome }),
    });
  }
  return out;
}
