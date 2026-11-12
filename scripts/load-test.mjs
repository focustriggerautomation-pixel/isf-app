#!/usr/bin/env node
// Phase 6 load tests (HDP-10 section 4, HDP-22): HT-L1 sustained, HT-L2 burst, HT-L3 WhatsApp burst,
// HT-L6 cold starts. No dependencies (Node 22 fetch). Writes an evidence report.
//
// Evidence counts only on the staging project at the production size (HDP-30 P-04; R-13). A run on
// the local stack checks the script, not the platform; the report says which.
//
//   node scripts/load-test.mjs --scenario L2 --users 3000 --seconds 300
//   node scripts/load-test.mjs --scenario L1 --users 3000 --seconds 1800 --tokens-file tokens.txt
//   node scripts/load-test.mjs --scenario L3 --messages 3000 --seconds 60      (needs WHATSAPP_APP_SECRET)
//   node scripts/load-test.mjs --scenario L6 --users 300 --seconds 600
//
// Env: SUPABASE_URL, EVENT_ID, TARGET (local|staging, default from the URL), and for L3
// WHATSAPP_APP_SECRET. The app path is rate limited per identity (G-IN-02, 30 a minute), so L1 and
// L6 at full size need a pool of synthetic users' access tokens (--tokens-file, one per line).
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (n, d) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : d);
const scenario = arg('--scenario', 'L2');
const users = Number(arg('--users', '50'));
const seconds = Number(arg('--seconds', '30'));
const messages = Number(arg('--messages', '300'));
const url = (process.env.SUPABASE_URL ?? 'http://localhost:54321').replace(/\/+$/, '');
const target = process.env.TARGET ?? (/localhost|127\.0\.0\.1/.test(url) ? 'local' : 'staging');
const eventId = process.env.EVENT_ID ?? 'startup-jathara-2026';
const tokens = arg('--tokens-file', null)
  ? readFileSync(arg('--tokens-file'), 'utf8').split(/\r?\n/).filter(Boolean)
  : [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The HDP-04 mix, roughly: mostly public questions, some choices of event days and venues.
const QUESTIONS = [
  'Where is the event held?',
  'When does registration open?',
  'Is there parking at the venue?',
  'What time is lunch?',
  'How do I reach the campus from the station?',
  'Where can I park',
  'What is the schedule for day 1?',
  'Is there wifi?',
];

const samples = [];
const statusCount = new Map();
function note(status, ms) {
  samples.push(ms);
  statusCount.set(status, (statusCount.get(status) ?? 0) + 1);
}

async function askOnce(i) {
  const token = tokens.length ? tokens[i % tokens.length] : null;
  const t0 = performance.now();
  try {
    const res = await fetch(`${url}/functions/v1/helpdesk`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ type: 'ask', eventId, message: QUESTIONS[i % QUESTIONS.length] }),
      signal: AbortSignal.timeout(30_000),
    });
    await res.arrayBuffer();
    note(res.status, performance.now() - t0);
  } catch {
    note(0, performance.now() - t0);
  }
}

async function sustained(thinkMin, thinkMax) {
  const end = Date.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: users }, async (_, u) => {
      await sleep(Math.random() * Math.min(10_000, seconds * 200)); // users arrive over the first seconds
      let n = 0;
      while (Date.now() < end) {
        await askOnce(u * 1000 + n++);
        await sleep(thinkMin + Math.random() * (thinkMax - thinkMin));
      }
    }),
  );
}

async function burst() {
  // Ramp to `users` requests in flight over 10 seconds, hold for `seconds`.
  const end = Date.now() + seconds * 1000;
  await Promise.all(
    Array.from({ length: users }, async (_, u) => {
      await sleep((u / users) * 10_000);
      let n = 0;
      while (Date.now() < end) await askOnce(u * 1000 + n++);
    }),
  );
}

async function whatsappBurst() {
  const secret = process.env.WHATSAPP_APP_SECRET;
  if (!secret) throw new Error('L3 needs WHATSAPP_APP_SECRET (the function under test must use the Meta mock)');
  const run = Date.now();
  await Promise.all(
    Array.from({ length: messages }, async (_, i) => {
      await sleep((i / messages) * seconds * 1000);
      const body = JSON.stringify({
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      id: `load-${run}-${i}`,
                      from: `9190${String(i).padStart(8, '0')}`,
                      type: 'text',
                      text: { body: QUESTIONS[i % QUESTIONS.length] },
                    },
                  ],
                },
              },
            ],
          },
        ],
      });
      const sig = `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`;
      const t0 = performance.now();
      try {
        const res = await fetch(`${url}/functions/v1/helpdesk-whatsapp`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-hub-signature-256': sig },
          body,
          signal: AbortSignal.timeout(30_000),
        });
        await res.arrayBuffer();
        note(res.status, performance.now() - t0);
      } catch {
        note(0, performance.now() - t0);
      }
    }),
  );
}

const started = new Date();
if (scenario === 'L1') await sustained(3000, 10_000);
else if (scenario === 'L2') await burst();
else if (scenario === 'L3') await whatsappBurst();
else if (scenario === 'L6')
  await sustained(20_000, 60_000); // long idle gaps let workers go cold
else throw new Error(`unknown scenario ${scenario}`);

samples.sort((a, b) => a - b);
const pct = (p) =>
  samples.length ? Math.round(samples[Math.min(samples.length - 1, Math.floor((p / 100) * samples.length))]) : 0;
const total = samples.length;
const ok = [...statusCount].filter(([s]) => s >= 200 && s < 300).reduce((n, [, c]) => n + c, 0);
const errors = total - ok;
const elapsed = (Date.now() - started.getTime()) / 1000;
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const md = [
  `# Load test ${scenario}, ${started.toISOString().slice(0, 10)}`,
  '',
  '| | |',
  '|---|---|',
  `| Date | ${started.toISOString()} |`,
  `| Target | ${target} (${url})${target === 'local' ? ' — checks the script only; not evidence for HT-L (HDP-30 P-04)' : ''} |`,
  `| Scenario | ${scenario}: ${scenario === 'L3' ? `${messages} WhatsApp messages over ${seconds} s` : `${users} users for ${seconds} s`}${tokens.length ? `, ${tokens.length} user tokens` : ', anonymous'} |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')} |`,
  `| Run by | ${process.env.RUN_BY ?? git('config', 'user.name')} |`,
  '',
  '| Measure | Value |',
  '|---|---|',
  `| Requests | ${total} in ${elapsed.toFixed(0)} s (${(total / elapsed).toFixed(1)}/s) |`,
  `| Latency p50 / p95 / p99 / max (ms) | ${pct(50)} / ${pct(95)} / ${pct(99)} / ${Math.round(samples.at(-1) ?? 0)} |`,
  `| Error rate | ${total ? ((errors / total) * 100).toFixed(2) : '0'}% (target below 0.5%) |`,
  `| Status codes | ${[...statusCount]
    .sort((a, b) => a[0] - b[0])
    .map(([s, c]) => `${s || 'network'}: ${c}`)
    .join(', ')} |`,
  `| 546 (resource limit) / 504 | ${statusCount.get(546) ?? 0} / ${statusCount.get(504) ?? 0} (target 0) |`,
  '',
].join('\n');
const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${started.toISOString().slice(0, 10)}-load-${scenario}-${target}.md`);
writeFileSync(file, md);
console.log(md);
