#!/usr/bin/env node
// Phase 6 failure drills (HDP-22 section 4) against a running stack, with an evidence report.
//   HT-O02 stop the backend lookup        HT-O03 push a broken pack
//   HT-O04 database unreachable 2 minutes  HT-O05 publish a wrong answer, then roll back (< 5 min)
// HT-O01 (kill one engine instance), HT-O06 (whole project down) and HT-O07 (restore to a spare
// project) need the staging project or the static site; they are listed in the report, not run.
//
// Local stack only (it changes grants and pauses the database container): never run against production.
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_TOKEN, VISITOR_TOKEN, OPS_SECRET, DB_CONTAINER
//      (default supabase_db_isf-jathara), EVENT_ID (default: the current event).
// Usage: node scripts/drills.mjs [--only HT-O02,HT-O05] [--outage-seconds 120]
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const url = (E.SUPABASE_URL ?? 'http://localhost:54321').replace(/\/+$/, '');
const need = ['SUPABASE_ANON_KEY', 'ADMIN_TOKEN', 'VISITOR_TOKEN', 'OPS_SECRET'].filter((n) => !E[n]);
if (need.length) {
  console.error(`missing env: ${need.join(', ')}`);
  process.exit(1);
}
if (!/localhost|127\.0\.0\.1/.test(url)) {
  console.error('drills change grants and pause the database: local stack only');
  process.exit(1);
}
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const only = arg('--only', '')?.split(',').filter(Boolean);
const outageSeconds = Number(arg('--outage-seconds', '120'));
const container = E.DB_CONTAINER ?? 'supabase_db_isf-jathara';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sql = (q) =>
  execFileSync('docker', ['exec', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-qtAc', q], {
    encoding: 'utf8',
  }).trim();
const eventId = E.EVENT_ID ?? sql(`select id from public.events where is_current`);

async function ask(message, token) {
  const t0 = Date.now();
  try {
    const res = await fetch(`${url}/functions/v1/helpdesk`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ type: 'ask', eventId, message }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = await res.json().catch(() => ({}));
    return { status: res.status, outcome: body.outcome, text: body.text ?? '', ms: Date.now() - t0 };
  } catch (e) {
    return { status: 0, outcome: 'network', text: String(e), ms: Date.now() - t0 };
  }
}
async function api(name, data) {
  const res = await fetch(`${url}/functions/v1/api`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: E.SUPABASE_ANON_KEY,
      authorization: `Bearer ${E.ADMIN_TOKEN}`,
    },
    body: JSON.stringify({ name, data }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`${name}: ${JSON.stringify(body.error)}`);
  return body.data;
}
const ops = (action) =>
  fetch(`${url}/functions/v1/helpdesk-ops`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-helpdesk-ops-secret': E.OPS_SECRET },
    body: JSON.stringify({ action }),
  }).then((r) => r.json());

const PUBLIC_Q = 'Where is the drill venue?';
const PERSONAL_Q = 'What is my registration status?';
const results = [];
const record = (id, title, pass, notes) => {
  results.push({ id, title, pass, notes });
  const label = pass === true ? 'PASS' : pass === false ? 'FAIL' : pass;
  console.log(`${label} ${id} ${title}\n  ${notes.join('\n  ')}`);
};

// A public answer the drills can check, published through the api like any content.
async function seedPublicAnswer(answer = 'The drill venue is Hall A.') {
  await api('saveFaq', { id: 'drill-venue', faq: { question: PUBLIC_Q, answer, order: 99, published: true } });
}
async function waitForAnswer(expected, timeoutMs) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const r = await ask(PUBLIC_Q, null);
    if (r.text.includes(expected)) return Date.now() - t0;
    await sleep(2000);
  }
  return null;
}

const drills = {
  async 'HT-O02'() {
    await seedPublicAnswer();
    await waitForAnswer('Hall A', 120_000);
    sql(`revoke execute on function helpdesk_api.lookup(text, text) from authenticated`);
    try {
      await sleep(1000);
      const pub = await ask(PUBLIC_Q, E.VISITOR_TOKEN);
      const personal = await ask(PERSONAL_Q, E.VISITOR_TOKEN);
      const lookupsOn =
        sql(`select f.body like '%"personalLookupsApp":true%' from helpdesk.pack_files f
          join helpdesk.active_packs a using (event_id, pack_version) where a.event_id = '${eventId}'`) === 't';
      const pass = pub.outcome === 'answer' && personal.status === 200 && personal.outcome === 'unavailable';
      record('HT-O02', 'Stop the backend lookup', lookupsOn ? pass : 'INCONCLUSIVE', [
        ...(lookupsOn
          ? []
          : ['personal lookups are switched off in the active pack, so "unavailable" does not prove the failure path']),
        `public answer: ${pub.status} ${pub.outcome} "${pub.text.slice(0, 60)}"`,
        `personal answer: ${personal.status} ${personal.outcome} "${personal.text.slice(0, 80)}"`,
      ]);
    } finally {
      sql(`grant execute on function helpdesk_api.lookup(text, text) to authenticated`);
    }
  },

  async 'HT-O03'() {
    const before = sql(`select pack_version from helpdesk.active_packs where event_id = '${eventId}'`);
    const next = Number(
      sql(`select coalesce(max(pack_version), 0) + 1 from helpdesk.pack_releases where event_id = '${eventId}'`),
    );
    // A tampered file: a real pack body under a forged signature.
    sql(`insert into helpdesk.pack_version_counters (event_id, last_version) values ('${eventId}', ${next})
         on conflict (event_id) do update set last_version = greatest(helpdesk.pack_version_counters.last_version, ${next})`);
    // Release row and file in one transaction (the file references the release), as the builder writes them.
    sql(`begin;
         insert into helpdesk.pack_releases (event_id, pack_version, path, content_hash, size_bytes, status)
         select event_id, ${next}, '${eventId}/v${next}.json', content_hash, size_bytes, 'ready'
         from helpdesk.pack_releases where event_id = '${eventId}' and pack_version = ${before};
         insert into helpdesk.pack_files (event_id, pack_version, body)
         select event_id, ${next}, replace(body, '"hmac":"hmac-sha256:', '"hmac":"hmac-sha256:00')
         from helpdesk.pack_files where event_id = '${eventId}' and pack_version = ${before};
         commit;`);
    const act = await ops('activate');
    const after = sql(`select pack_version from helpdesk.active_packs where event_id = '${eventId}'`);
    const status = sql(
      `select status from helpdesk.pack_releases where event_id = '${eventId}' and pack_version = ${next}`,
    );
    const alert = sql(
      `select count(*) from helpdesk.failures where event_id = '${eventId}' and pack_version = ${next}`,
    );
    const pub = await ask(PUBLIC_Q, null);
    // What must hold: the forged file is rejected and never becomes active, and answers keep coming.
    // The active version may still move while this runs: a good pack published by the drill itself
    // (or by content work) activates normally, which is not a failure.
    const pass = Number(after) !== next && status === 'rejected' && Number(alert) > 0 && pub.outcome === 'answer';
    record('HT-O03', 'Push a broken pack', pass, [
      `forged v${next}: ${status}; active v${after} (was v${before}), never the forged one; failure rows (alert): ${alert}`,
      `activation result: ${JSON.stringify(act.results ?? act).slice(0, 160)}`,
      `public answer still served: ${pub.outcome}`,
    ]);
  },

  async 'HT-O04'() {
    await seedPublicAnswer();
    await waitForAnswer('Hall A', 120_000);
    // The static host's public pack copy (a GitHub Action every 15 minutes in production): refresh it
    // now so it holds the active pack. FALLBACK_OUT_DIR is the folder the local static server serves.
    const fallbackDir = E.FALLBACK_OUT_DIR;
    let fallbackNote = 'FALLBACK_OUT_DIR not set: no public pack copy was published for this drill';
    if (fallbackDir) {
      execFileSync('node', [join(root, 'scripts', 'build-static-fallback.mjs')], {
        env: { ...E, SUPABASE_URL: url, SUPABASE_ANON_KEY: E.SUPABASE_ANON_KEY, OUT_DIR: fallbackDir },
        stdio: 'ignore',
      });
      const copy = JSON.parse(readFileSync(join(fallbackDir, 'pack', `${eventId}.json`), 'utf8'));
      const active = sql(`select pack_version from helpdesk.active_packs where event_id = '${eventId}'`);
      fallbackNote = `public pack copy on the static host: v${copy.packVersion} (active v${active})`;
    }
    execFileSync('docker', ['pause', container]);
    const samples = [];
    const t0 = Date.now();
    try {
      while (Date.now() - t0 < outageSeconds * 1000) {
        samples.push({ kind: 'public', ...(await ask(PUBLIC_Q, null)) });
        samples.push({ kind: 'personal', ...(await ask(PERSONAL_Q, E.VISITOR_TOKEN)) });
        await sleep(5000);
      }
    } finally {
      execFileSync('docker', ['unpause', container]);
    }
    const recovered = await waitForAnswer('Hall A', 120_000);
    const pub = samples.filter((s) => s.kind === 'public');
    const per = samples.filter((s) => s.kind === 'personal');
    const pubOk = pub.filter((s) => s.outcome === 'answer').length;
    const perGraceful = per.filter((s) => s.status > 0 && s.status < 500 && s.text).length;
    const pass = pubOk === pub.length && perGraceful === per.length && recovered !== null;
    record('HT-O04', `Database unreachable for ${outageSeconds} s`, pass, [
      fallbackNote,
      `public answers during the outage: ${pubOk}/${pub.length}`,
      `personal answers failing gracefully (a reply, no 5xx): ${perGraceful}/${per.length}; outcomes: ${[...new Set(per.map((s) => `${s.status} ${s.outcome}`))].join(', ')}`,
      `recovered after unpause: ${recovered === null ? 'NO' : `${Math.round(recovered / 1000)} s`}`,
    ]);
  },

  async 'HT-O05'() {
    await seedPublicAnswer('The drill venue is Hall A.');
    await waitForAnswer('Hall A', 120_000);
    await seedPublicAnswer('The drill venue is Hall Z (wrong).');
    const wrongAfter = await waitForAnswer('Hall Z', 180_000);
    const t0 = Date.now();
    await seedPublicAnswer('The drill venue is Hall A.');
    const fixed = await waitForAnswer('Hall A', 300_000);
    const total = fixed === null ? null : Date.now() - t0;
    // If the wrong answer never went live there was nothing to roll back, so the time measured
    // means nothing: say INCONCLUSIVE instead of passing on an empty measurement.
    const pass = wrongAfter === null ? 'INCONCLUSIVE' : total !== null && total < 5 * 60_000;
    record('HT-O05', 'Publish a wrong answer, then roll back', pass, [
      ...(wrongAfter === null
        ? ['the wrong answer never became live, so the rollback was not exercised (is activation running?)']
        : []),
      `wrong answer live after ${wrongAfter === null ? 'never' : `${Math.round(wrongAfter / 1000)} s`}`,
      `rollback live after ${total === null ? 'more than 5 minutes' : `${Math.round(total / 1000)} s`} (target under 5 minutes)`,
    ]);
  },
};

for (const [id, run] of Object.entries(drills)) {
  if (only.length && !only.includes(id)) continue;
  try {
    await run();
  } catch (e) {
    record(id, 'drill error', false, [String(e instanceof Error ? e.message : e)]);
  }
}
const notRun = [
  ['HT-O01', 'Kill one engine instance', 'staging: needs several Edge workers (one local runtime only)'],
  [
    'HT-O06',
    'Whole Supabase project unreachable',
    'run in phase 5 (static page with the gateway stopped); repeat on staging',
  ],
  [
    'HT-O07',
    'Restore from backup to a spare project',
    'owner action: needs the Pro plan backups and a spare project (R-13)',
  ],
];

const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const date = new Date().toISOString();
const pack = sql(`select pack_version from helpdesk.active_packs where event_id = '${eventId}'`);
const md = [
  `# Failure drill evidence, ${date.slice(0, 10)}`,
  '',
  '| | |',
  '|---|---|',
  `| Date | ${date} |`,
  `| Environment | local Supabase stack (${url}), functions served by \`supabase functions serve\` |`,
  `| Event and pack version | ${eventId}, active v${pack} at the end |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? ' (with uncommitted changes)' : ''} |`,
  `| Run by | ${E.RUN_BY ?? git('config', 'user.name')} |`,
  '',
  '| ID | Drill | Result | Observed |',
  '|---|---|---|---|',
  ...results.map(
    (r) =>
      `| ${r.id} | ${r.title} | ${r.pass === true ? 'PASS' : r.pass === false ? 'FAIL' : r.pass} | ${r.notes.join('<br>')} |`,
  ),
  ...notRun.map(([id, t, why]) => `| ${id} | ${t} | NOT RUN | ${why} |`),
  '',
].join('\n');
const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
writeFileSync(join(dir, `${date.slice(0, 10)}-failure-drills.md`), md);
process.exit(results.some((r) => r.pass === false) ? 1 : 0);
