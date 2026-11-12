/**
 * The scan (HDP-21 section 5): one call that checks every part the Help Desk depends on and names
 * the owner to call. Every check is real; a check that cannot run says SKIP with the reason, never
 * PASS. Results are saved in helpdesk.scan_runs.
 */
import { validatePack } from '../pack/validate';
import type { OpsPorts } from '../types';
import { runGolden, SECURITY_GOLDEN } from './golden';

export type CheckStatus = 'PASS' | 'FAIL' | 'SKIP';

export interface ScanLine {
  area: string;
  eventId: string | null;
  status: CheckStatus;
  detail: string;
  /** Who to call when it fails (HDP-21 section 7). */
  owner: string;
}

export interface ScanReport {
  at: string;
  overall: CheckStatus;
  lines: ScanLine[];
  failingAreas: string[];
}

export interface ScanOptions {
  secret: string;
  production: boolean;
  /** Access token of a synthetic app user for the LOOKUP line (never a real person). */
  syntheticUserToken: string | null;
  /** Whether the WhatsApp channel is configured (HQ-14). */
  whatsappConfigured?: boolean;
  now?: () => Date;
}

const ms = (since: number) => Math.round(performance.now() - since);

export async function runScan(ports: OpsPorts, opts: ScanOptions): Promise<ScanReport> {
  const now = opts.now ?? (() => new Date());
  const lines: ScanLine[] = [];
  const line = (area: string, eventId: string | null, status: CheckStatus, detail: string, owner: string) =>
    lines.push({ area, eventId, status, detail, owner });

  // DB: the helpdesk schema answers (read); the scan_runs insert at the end is the write.
  let events: string[] = [];
  try {
    const t = performance.now();
    events = await ports.activeEvents();
    const failures = await ports.failureCounts(5);
    line('DB', null, 'PASS', `helpdesk schema read in ${ms(t)} ms`, 'Backend on-call');
    const platform = Object.entries(failures).filter(([code]) =>
      [
        'EDGE_546_RESOURCE',
        'EDGE_504_TIMEOUT',
        'DB_UNREACHABLE',
        'STORAGE_UNREACHABLE',
        'FLUSH_FAILED',
        'INTERNAL',
      ].includes(code),
    );
    const total = platform.reduce((n, [, c]) => n + c, 0);
    line(
      'LIMITS',
      null,
      total === 0 ? 'PASS' : 'FAIL',
      total === 0 ? 'no platform failures in 5 min' : platform.map(([c, n]) => `${c} ${n}`).join(', ') + ' in 5 min',
      'Help Desk on-call',
    );
    const stale = (await ports.releases(null, 'ready')).filter(
      (r) => now().getTime() - Date.parse(r.builtAt) > 120_000,
    );
    line(
      'RELEASE',
      null,
      stale.length ? 'FAIL' : 'PASS',
      stale.length
        ? `PACK_STALE: ${stale.map((r) => `${r.eventId} v${r.packVersion}`).join(', ')}`
        : 'no release waiting over 2 min',
      'Backend (activation webhook and cron)',
    );
  } catch (error) {
    line(
      'DB',
      null,
      'FAIL',
      `helpdesk schema unreachable: ${error instanceof Error ? error.message : String(error)}`,
      'Supabase status / backend on-call',
    );
  }

  if (events.length === 0)
    line('EVENT', null, 'FAIL', 'no event has an active Help Desk pack', 'Backend / content owner');

  for (const eventId of events) {
    const active = await ports.activeRelease(eventId).catch(() => null);
    if (!active) {
      line('EVENT', eventId, 'FAIL', 'active pack not found', 'Backend');
      continue;
    }
    let raw: string | null = null;
    try {
      const t = performance.now();
      raw = await ports.readPack(active.path);
      line('STORAGE', eventId, 'PASS', `file v${active.packVersion} downloaded in ${ms(t)} ms`, 'Supabase status');
    } catch (error) {
      line(
        'STORAGE',
        eventId,
        'FAIL',
        `download failed: ${error instanceof Error ? error.message : String(error)}`,
        'Supabase status / backend',
      );
    }
    if (raw === null) continue;
    const check = await validatePack(raw, { secret: opts.secret, eventId, production: opts.production, rules: true });
    if (!check.ok) {
      line(
        'FILE',
        eventId,
        'FAIL',
        `${check.code} at ${check.stage}: ${check.detail.slice(0, 300)}`,
        'Backend (pack builder) / content owner',
      );
      continue;
    }
    const pack = check.pack;
    const ageMin = Math.round((now().getTime() - Date.parse(pack.builtAt)) / 60_000);
    line(
      'FILE',
      eventId,
      'PASS',
      `v${pack.packVersion} active, built ${ageMin} min ago; hmac, hash, schema and rules pass`,
      'Backend',
    );

    const langs = pack.body.event.languages;
    const missing = langs.filter((l) => !pack.body.contacts.safetyRoute[l]);
    line(
      'SAFETY',
      eventId,
      missing.length ? 'FAIL' : 'PASS',
      missing.length ? `SAFETY_ROUTE_MISSING in ${missing.join(', ')}` : `route present (${langs.join(', ')})`,
      'Content owner (critical)',
    );

    if (opts.syntheticUserToken) {
      const t = performance.now();
      try {
        const r = await ports.lookup(opts.syntheticUserToken, 'registration.status', eventId);
        line(
          'LOOKUP',
          eventId,
          r.status === 'unavailable' ? 'FAIL' : 'PASS',
          `synthetic user, registration.status ${r.status} in ${ms(t)} ms`,
          'Backend (lookup function)',
        );
      } catch (error) {
        line(
          'LOOKUP',
          eventId,
          'FAIL',
          `lookup failed: ${error instanceof Error ? error.message : String(error)}`,
          'Backend (lookup function)',
        );
      }
    } else {
      line(
        'LOOKUP',
        eventId,
        'SKIP',
        'no synthetic user token configured (HELPDESK_SCAN_USER_TOKEN)',
        'Help Desk on-call',
      );
    }
    line(
      'API',
      eventId,
      'SKIP',
      'help-request dry run needs a dry-run mode in the api operation (not built)',
      'Backend',
    );
    if (opts.whatsappConfigured) {
      try {
        const q = await ports.waQueueStats();
        const sig = (await ports.failureCounts(5)).SIG_INVALID ?? 0;
        // HDP-21 section 7: alert when the oldest queued message is over 30 seconds old.
        const slow = q.oldestInboundSeconds > 30 || q.oldestOutboundSeconds > 30;
        line(
          'WHATSAPP',
          eventId,
          slow ? 'FAIL' : 'PASS',
          `queue ${q.inbound} in / ${q.outbound} out; oldest ${Math.max(q.oldestInboundSeconds, q.oldestOutboundSeconds)} s`,
          'WhatsApp and operations',
        );
        line('WHATSAPP', eventId, sig > 10 ? 'FAIL' : 'PASS', `signature failures ${sig} in 5 min`, 'Security owner');
        // HQ-29: content of a closed handover must be gone within 24 hours. Open takeovers have no
        // approved deadline, so they are reported, not failed.
        const t = await ports.waTakeoverStats();
        line(
          'WHATSAPP',
          eventId,
          t.overdue > 0 ? 'FAIL' : 'PASS',
          `staff takeovers ${t.open} open (oldest ${Math.round(t.oldestOpenSeconds / 60)} min); ${t.overdue} past the deletion deadline`,
          'Privacy owner',
        );
      } catch (error) {
        line(
          'WHATSAPP',
          eventId,
          'FAIL',
          `queue unreadable: ${error instanceof Error ? error.message : String(error)}`,
          'WhatsApp and operations',
        );
      }
    } else {
      line(
        'WHATSAPP',
        eventId,
        'SKIP',
        'WhatsApp not configured (no business number yet, HQ-14)',
        'WhatsApp and operations',
      );
    }
    line(
      'AI',
      eventId,
      'SKIP',
      pack.body.features.aiStepEnabled ? 'switched on in the pack but no provider is wired' : 'disabled',
      'Owner (CF-01)',
    );

    const eventGolden = await ports.goldenQuestions(eventId).catch(() => []);
    const golden = await runGolden(pack, [...SECURITY_GOLDEN, ...eventGolden]);
    line(
      'GOLDEN',
      eventId,
      golden.failed.length ? 'FAIL' : 'PASS',
      `${golden.total} questions (${eventGolden.length} for this event): ${golden.passed} pass, ${golden.failed.length} fail` +
        (golden.failed.length ? ` -> ${golden.failed.map((f) => f.id).join(', ')}` : ''),
      'Content owner / Help Desk on-call',
    );
  }

  const failingAreas = [...new Set(lines.filter((l) => l.status === 'FAIL').map((l) => l.area))];
  const report: ScanReport = {
    at: now().toISOString(),
    overall: failingAreas.length ? 'FAIL' : 'PASS',
    lines,
    failingAreas,
  };
  try {
    await ports.saveScan({
      eventId: events.length === 1 ? events[0]! : null,
      results: report,
      overall: report.overall,
    });
  } catch {
    report.lines.push({
      area: 'DB',
      eventId: null,
      status: 'FAIL',
      detail: 'scan result could not be saved (write failed)',
      owner: 'Backend on-call',
    });
    report.overall = 'FAIL';
    if (!report.failingAreas.includes('DB')) report.failingAreas.push('DB');
  }
  return report;
}

/** The scan as the plain-text table of HDP-21 section 5. */
export function formatScan(report: ScanReport): string {
  const rows = report.lines.map(
    (l) => `${l.area.padEnd(9)}${(l.eventId ?? '').padEnd(24)}${l.detail.padEnd(70).slice(0, 70)} ${l.status}`,
  );
  const result = report.failingAreas.length
    ? `RESULT   ${report.failingAreas.length} failing area(s) -> ${report.failingAreas.join(', ')}`
    : 'RESULT   all areas pass';
  return [...rows, result].join('\n');
}
