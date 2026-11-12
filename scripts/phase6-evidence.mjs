#!/usr/bin/env node
// Phase 6 evidence (HDP-22 section 5): runs the functions test suite, collects every test whose name
// carries an HDP-22 ID (HT-S.., HT-O.., HT-L..), and writes a dated report with environment, code
// version, results and who ran it. A requirement is "verified" only with such a report.
//
// Usage: node scripts/phase6-evidence.mjs [--env local|ci|staging] [--by "Name"]
// Writes docs/helpdesk/evidence/<date>-security-tests.md and exits 1 if any tagged test failed.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const env = arg('--env', process.env.CI ? 'ci' : 'local');
const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const by = arg('--by', process.env.GITHUB_ACTOR ?? git('config', 'user.name') ?? 'unknown');
const sha = git('rev-parse', '--short', 'HEAD');
const dirty = git('status', '--porcelain') ? ' (with uncommitted changes)' : '';

// Every HDP-22 security test; HT-S12 is the AI path (switched off, HQ-01).
const SECURITY = Array.from({ length: 18 }, (_, i) => `HT-S${String(i + 1).padStart(2, '0')}`);

const out = join(tmpdir(), `isf-phase6-${process.pid}.json`);
const run = spawnSync('npx', ['vitest', 'run', '--reporter=json', `--outputFile=${out}`], {
  cwd: join(root, 'functions'),
  stdio: ['ignore', 'ignore', 'inherit'],
  shell: process.platform === 'win32',
});
let report;
try {
  report = JSON.parse(readFileSync(out, 'utf8'));
} catch {
  console.error(`test run produced no report (exit ${run.status})`);
  process.exit(1);
} finally {
  rmSync(out, { force: true });
}

const byId = new Map(SECURITY.map((id) => [id, []]));
for (const file of report.testResults ?? []) {
  for (const t of file.assertionResults ?? []) {
    const name = [...(t.ancestorTitles ?? []), t.title].join(' › ');
    for (const id of new Set(name.match(/HT-[SOL]\d{2}/g) ?? [])) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push({ name, status: t.status, file: file.name.replace(/\\/g, '/').split('/functions/')[1] });
    }
  }
}

const date = new Date().toISOString().slice(0, 10);
const rows = [...byId.entries()].map(([id, tests]) => {
  const failed = tests.filter((t) => t.status !== 'passed');
  const result = !tests.length ? 'NO TEST' : failed.length ? 'FAIL' : 'PASS';
  return { id, tests, result };
});
const failedCount = rows.filter((r) => r.result === 'FAIL').length;
const missing = rows.filter((r) => r.result === 'NO TEST').map((r) => r.id);

const md = [
  `# Security test evidence, ${date}`,
  '',
  '| | |',
  '|---|---|',
  `| Date | ${new Date().toISOString()} |`,
  `| Environment | ${env} (functions test suite: unit tests and PGlite with the real migrations) |`,
  `| Code version | ${sha}${dirty} |`,
  `| Pack version | test packs built by the tests |`,
  `| Run by | ${by} |`,
  `| Suite totals | ${report.numPassedTests} passed, ${report.numFailedTests} failed, ${report.numTotalTests} total |`,
  `| Result | ${failedCount ? `${failedCount} ID(s) failed` : 'all tagged tests passed'}${missing.length ? `; no test for ${missing.join(', ')}` : ''} |`,
  '',
  '| ID | Result | Tests |',
  '|---|---|---|',
  ...rows.map(
    (r) =>
      `| ${r.id} | ${r.result} | ${r.tests.map((t) => `${t.status === 'passed' ? '✓' : '✗'} ${t.name} (\`${t.file}\`)`).join('<br>') || '–'} |`,
  ),
  '',
].join('\n');

const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${date}-security-tests.md`);
writeFileSync(file, md);
console.log(`${file}: ${rows.filter((r) => r.result === 'PASS').length}/${rows.length} IDs pass`);
process.exit(failedCount || run.status ? 1 : 0);
