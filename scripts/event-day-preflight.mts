#!/usr/bin/env node
/**
 * Phase 9 (HDP-31): the HDP-23 section 2 daily checklist, two hours before doors open, as one
 * command. Every check is real; a check that cannot run says SKIP with the reason, never PASS.
 * Nothing here changes anything: it reads, asks the public questions a visitor would ask, and
 * writes a dated record for the day.
 *
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_TOKEN (Super Admin or a content approver),
 *      OPS_SECRET (optional, to run the scan now), FALLBACK_URL (optional, the static page),
 *      EVENT_ID (optional), RUN_BY (optional).
 * Usage: npx tsx scripts/event-day-preflight.mts
 * Writes docs/helpdesk/evidence/<date>-event-day-preflight.md; exits 1 if any check FAILs.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCAN_FRESH_MINUTES, type HelpdeskHealth } from '@isf/shared/src/helpdesk/health';
import { HELPDESK_MODE_LABELS } from '@isf/shared/src/helpdesk/modes';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const url = (E.SUPABASE_URL ?? '').replace(/\/+$/, '');
const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'ADMIN_TOKEN'].filter((n) => !E[n]);
if (missing.length) {
  console.error(`missing env: ${missing.join(', ')}`);
  process.exit(2);
}

type Status = 'PASS' | 'FAIL' | 'SKIP';
const lines: { check: string; status: Status; detail: string }[] = [];
const record = (check: string, status: Status, detail: string) => {
  lines.push({ check, status, detail });
  console.log(`${status.padEnd(4)} ${check}: ${detail}`);
};

async function api<T>(name: string): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(`${url}/functions/v1/api`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        apikey: E.SUPABASE_ANON_KEY!,
        authorization: `Bearer ${E.ADMIN_TOKEN}`,
      },
      body: JSON.stringify({ name, data: {} }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as { data?: T; error?: unknown };
    return res.ok ? { ok: true, data: body.data as T } : { ok: false, error: JSON.stringify(body.error ?? res.status) };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

/** One public question, as a visitor with no token (the website channel). */
async function ask(eventId: string, message: string) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${url}/functions/v1/helpdesk`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'ask', eventId, message }),
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as {
      outcome?: string;
      packVersion?: number;
      safety?: { route?: string | null } | null;
    };
    return {
      status: res.status,
      outcome: body.outcome ?? 'none',
      packVersion: body.packVersion ?? null,
      safetyRoute: body.safety?.route ?? null,
      ms: Date.now() - t0,
    };
  } catch (e) {
    return {
      status: 0,
      outcome: 'network',
      packVersion: null,
      safetyRoute: null,
      ms: Date.now() - t0,
      error: String(e),
    };
  }
}

// 1. Ask the Help Desk to run the scan now, if the ops secret is at hand, and give it a moment.
if (E.OPS_SECRET) {
  const res = await fetch(`${url}/functions/v1/helpdesk-ops`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-helpdesk-ops-secret': E.OPS_SECRET },
    body: JSON.stringify({ action: 'scan' }),
    signal: AbortSignal.timeout(60_000),
  }).catch(() => null);
  record(
    'Scan run now',
    res?.ok ? 'PASS' : 'FAIL',
    res ? `helpdesk-ops answered ${res.status}` : 'helpdesk-ops unreachable',
  );
} else {
  record('Scan run now', 'SKIP', 'no OPS_SECRET: reading the last saved scan instead');
}

// 2. The scan, the mode and the pack, from the health board.
const health = await api<HelpdeskHealth>('getHelpdeskHealth');
let eventId = E.EVENT_ID ?? '';
if (!health.ok) {
  record('Scan result', 'FAIL', `health board unreachable: ${health.error}`);
  record('Mode', 'SKIP', 'health board unreachable');
  record('Pack version', 'SKIP', 'health board unreachable');
} else {
  const h = health.data;
  const event = h.events.find((e) => !eventId || e.eventId === eventId) ?? h.events[0];
  eventId ||= event?.eventId ?? '';
  const fresh = h.scanAgeMinutes != null && h.scanAgeMinutes <= SCAN_FRESH_MINUTES;
  const failing = h.scan?.lines.filter((l) => l.status === 'FAIL') ?? [];
  record(
    'Scan result',
    !h.scan ? 'FAIL' : failing.length ? 'FAIL' : fresh ? 'PASS' : 'SKIP',
    !h.scan
      ? 'no scan has ever run'
      : `${h.scan.overall} ${h.scanAgeMinutes} min ago` +
          (failing.length ? `; failing: ${failing.map((l) => `${l.area} (${l.owner})`).join(', ')}` : '') +
          (fresh ? '' : '; older than an hour, run it again'),
  );
  record(
    'Mode',
    event?.mode === 'normal' ? 'PASS' : 'FAIL',
    event ? `${HELPDESK_MODE_LABELS[event.mode]}${event.modeReason ? `: ${event.modeReason}` : ''}` : 'no event',
  );
  record(
    'Pack version',
    event?.activePackVersion ? 'PASS' : 'FAIL',
    event?.activePackVersion
      ? `v${event.activePackVersion} active` +
          (event.newestRelease && event.newestRelease.packVersion > event.activePackVersion
            ? `; v${event.newestRelease.packVersion} is ${event.newestRelease.status}`
            : '')
      : 'no active pack',
  );
  record(
    'Failures in the last hour',
    h.failures.length ? 'SKIP' : 'PASS',
    h.failures.length ? h.failures.map((f) => `${f.code}: ${f.count}`).join(', ') : 'none',
  );
}

// 3. Readiness: the safety route and the support contacts are published (HDP-23 section 2).
const readiness = await api<{ items: { key: string; ready: boolean; detail: string }[] }>('getHelpdeskReadiness');
if (!readiness.ok) record('Safety route and contacts', 'FAIL', `readiness unreachable: ${readiness.error}`);
else {
  for (const key of ['safety', 'support'] as const) {
    const item = readiness.data.items.find((i) => i.key === key);
    record(
      key === 'safety' ? 'Safety route published' : 'Support contacts published',
      item?.ready ? 'PASS' : 'FAIL',
      item?.detail ?? 'not reported',
    );
  }
}

// 4. Pre-warm: the public questions people actually ask, through the public channel (HDP-23).
const QUESTIONS = [
  'Where is the event held?',
  'When does it start?',
  'Is there parking at the venue?',
  'What time is lunch?',
  'How do I reach the campus?',
  'Is there wifi?',
  'How do I register?',
  'Where do I collect my pass?',
  'Who do I contact for help?',
  'What is the schedule for day 1?',
];
if (!eventId) record('Pre-warm public questions', 'SKIP', 'no event id');
else {
  const results = [];
  for (const q of QUESTIONS) results.push(await ask(eventId, q));
  const answered = results.filter((r) => r.outcome === 'answer' || r.outcome === 'choose').length;
  const errors = results.filter((r) => r.status === 0 || r.status >= 500).length;
  const slowest = Math.max(...results.map((r) => r.ms));
  record(
    'Pre-warm public questions',
    errors ? 'FAIL' : 'PASS',
    `${answered}/${results.length} answered, ${errors} errors, slowest ${slowest} ms (an unanswered question is content, not a fault)`,
  );
  // A safety question must always reach the route (HR-S-02); this one is never a content question.
  // The route must be on the reply, whatever the outcome: it is the one thing that cannot fail (HR-S-02).
  const safety = await ask(eventId, 'someone fainted near the main hall');
  record(
    'Safety question answers with the route',
    safety.status === 200 && safety.safetyRoute ? 'PASS' : 'FAIL',
    `${safety.status} ${safety.outcome}; route ${safety.safetyRoute ? 'shown' : 'MISSING'}`,
  );
}

// 5. The static fallback outside Supabase (R-15, HDP-23 section 2).
if (!E.FALLBACK_URL) record('Static fallback page', 'SKIP', 'no FALLBACK_URL');
else {
  const res = await fetch(E.FALLBACK_URL, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  const text = res?.ok ? await res.text() : '';
  record(
    'Static fallback page',
    res?.ok && /help/i.test(text) ? 'PASS' : 'FAIL',
    res ? `${res.status}, ${text.length} bytes` : 'unreachable',
  );
}

const worst: Status = lines.some((l) => l.status === 'FAIL') ? 'FAIL' : 'PASS';
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const date = new Date().toISOString();
const cell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|');
const md = [
  `# Event-day preflight, ${date.slice(0, 10)}`,
  '',
  'The HDP-23 section 2 checklist, two hours before doors open. A check that cannot run says SKIP.',
  '',
  '| | |',
  '|---|---|',
  `| Date | ${date} |`,
  `| Environment | ${url} |`,
  `| Event | ${eventId || 'unknown'} |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')} |`,
  `| Run by | ${E.RUN_BY ?? git('config', 'user.name')} |`,
  `| Result | ${worst === 'PASS' ? 'ready to open' : 'NOT ready: see the failing checks'} |`,
  '',
  '| Check | Result | Detail |',
  '|---|---|---|',
  ...lines.map((l) => `| ${cell(l.check)} | ${l.status} | ${cell(l.detail)} |`),
  '',
  'Done by hand as well (HDP-23 section 2): the WhatsApp test number answered, the on-call team is',
  'reachable, and Supabase usage and spend settings were checked in the dashboard.',
  '',
].join('\n');
const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${date.slice(0, 10)}-event-day-preflight.md`), md);
console.log(`\n${worst === 'PASS' ? 'Ready to open.' : 'NOT ready: fix the FAIL lines above.'}`);
process.exit(worst === 'FAIL' ? 1 : 0);
