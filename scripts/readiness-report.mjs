#!/usr/bin/env node
// Phase 7 (HDP-31): the pack readiness tracker (HDP-14 section 5) as a dated evidence report
// (HDP-22 section 5). Reads it through the api as a signed-in Super Admin or content approver.
//
// Env: SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_TOKEN (an access token), RUN_BY (optional)
// Usage: node scripts/readiness-report.mjs  -> docs/helpdesk/evidence/<date>-readiness.md; exit 1 if not ready
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const url = (E.SUPABASE_URL ?? '').replace(/\/+$/, '');
const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'ADMIN_TOKEN'].filter((n) => !E[n]);
if (missing.length) {
  console.error(`missing env: ${missing.join(', ')}`);
  process.exit(2);
}

const res = await fetch(`${url}/functions/v1/api`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    apikey: E.SUPABASE_ANON_KEY,
    authorization: `Bearer ${E.ADMIN_TOKEN}`,
  },
  body: JSON.stringify({ name: 'getHelpdeskReadiness', data: {} }),
});
const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`readiness not read: ${res.status} ${JSON.stringify(body.error ?? body)}`);
  process.exit(2);
}
const r = body.data;
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const date = new Date().toISOString();
const cell = (s) => String(s).replace(/\|/g, '\\|');
const md = [
  `# Pack readiness, ${date.slice(0, 10)}`,
  '',
  '| | |',
  '|---|---|',
  `| Date | ${date} |`,
  `| Environment | ${url} |`,
  `| Event | ${cell(r.eventName)} (${r.eventId}) |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? ' (with uncommitted changes)' : ''} |`,
  `| Run by | ${E.RUN_BY ?? git('config', 'user.name')} |`,
  `| Result | ${r.ready ? 'READY' : 'NOT READY'} |`,
  '',
  '| Item | Ready? | Detail |',
  '|---|---|---|',
  ...r.items.map((i) => `| ${cell(i.label)} | ${i.ready ? 'Yes' : '**No**'} | ${cell(i.detail)} |`),
  '',
].join('\n');
const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${date.slice(0, 10)}-readiness.md`);
writeFileSync(file, md);
console.log(md);
process.exit(r.ready ? 0 : 1);
