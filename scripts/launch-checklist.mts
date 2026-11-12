/**
 * Phase 8 (HDP-31): the HDP-26 acceptance and launch checklist, filled in from what this repository
 * can prove, plus the owner-action register for everything still open. A box is ticked only with
 * the evidence named next to it; the decision rules live in `@isf/shared` (helpdesk/launch.ts).
 *
 * Reads: docs/helpdesk/evidence/*.md (security tests, failure drills, load, readiness) and the
 * repository. With SUPABASE_URL, SUPABASE_ANON_KEY and ADMIN_TOKEN it also reads the live pack
 * readiness (getHelpdeskReadiness) for L-01 to L-03 and A-02, and the live scan (getHelpdeskHealth)
 * to see whether any pack has switched the AI step on.
 *
 * Usage: npx tsx scripts/launch-checklist.mts
 * Writes docs/helpdesk/evidence/<date>-launch-checklist.md.
 * Exit: 0 only when every mandatory box is ticked; 1 while any is open (HDP-26). The four AI boxes
 * do not count while the AI step is off, and become mandatory the moment a pack switches it on.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HelpdeskHealth } from '@isf/shared/src/helpdesk/health';
import {
  aiRows,
  launchVerdict,
  ownerActions,
  type LaunchRow,
  type LaunchSection,
} from '@isf/shared/src/helpdesk/launch';
import type { HelpdeskReadiness } from '@isf/shared/src/helpdesk/readiness';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const evidenceDir = join(root, 'docs', 'helpdesk', 'evidence');

interface Report {
  file: string;
  date: string;
  text: string;
}

/** The newest evidence file whose name ends with `suffix`. */
function newest(suffix: string): Report | null {
  if (!existsSync(evidenceDir)) return null;
  const file = readdirSync(evidenceDir)
    .filter((f) => f.endsWith(suffix))
    .sort()
    .at(-1);
  return file ? { file, date: file.slice(0, 10), text: readFileSync(join(evidenceDir, file), 'utf8') } : null;
}

const security = newest('-security-tests.md');
const drills = newest('-failure-drills.md');
const readinessFile = newest('-readiness.md');
const loadFiles = existsSync(evidenceDir) ? readdirSync(evidenceDir).filter((f) => /-load-.*\.md$/.test(f)) : [];

/** Result of one tagged row in an evidence table: PASS, FAIL, INCONCLUSIVE, NOT RUN or null. */
const resultOf = (report: Report | null, id: string): string | null => {
  if (!report) return null;
  const wide = report.text.match(new RegExp(`^\\|\\s*${id}\\s*\\|[^|]*\\|\\s*([A-Z ]+?)\\s*\\|`, 'm'));
  const narrow = report.text.match(new RegExp(`^\\|\\s*${id}\\s*\\|\\s*([A-Z ]+?)\\s*\\|`, 'm'));
  return wide?.[1] ?? narrow?.[1] ?? null;
};
const allPass = (report: Report | null, ids: string[]) => ids.every((id) => resultOf(report, id) === 'PASS');
const states = (report: Report | null, ids: string[]) =>
  ids.map((id) => `${id} ${resultOf(report, id) ?? 'no record'}`).join(', ');

/** The api, when the caller supplies a token. */
async function api<T>(name: string): Promise<T | null> {
  if (!E.SUPABASE_URL || !E.SUPABASE_ANON_KEY || !E.ADMIN_TOKEN) return null;
  const res = await fetch(`${E.SUPABASE_URL.replace(/\/+$/, '')}/functions/v1/api`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      apikey: E.SUPABASE_ANON_KEY,
      authorization: `Bearer ${E.ADMIN_TOKEN}`,
    },
    body: JSON.stringify({ name, data: {} }),
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json().catch(() => null)) as { data?: T } | null;
  return body?.data ?? null;
}

const readiness = await api<HelpdeskReadiness>('getHelpdeskReadiness');
const health = await api<HelpdeskHealth>('getHelpdeskHealth');

/**
 * Is the AI step on anywhere? The live scan line wins; otherwise the pack builder itself, which
 * writes `aiStepEnabled: false` into every pack it builds (CF-01, HQ-01 default off).
 */
function aiState(): { enabled: boolean; evidence: string } {
  const line = health?.scan?.lines.find((l) => l.area === 'AI');
  if (line) {
    return {
      enabled: /switched on/i.test(line.detail),
      evidence: `live scan ${new Date(health!.scan!.at).toISOString().slice(0, 16)}Z, AI line: ${line.detail}`,
    };
  }
  const builder = readFileSync(join(root, 'functions', 'src', 'content', 'helpdeskPack.ts'), 'utf8');
  const off = /aiStepEnabled:\s*false/.test(builder);
  return {
    enabled: !off,
    evidence: off
      ? 'the pack builder writes aiStepEnabled: false into every pack (functions/src/content/helpdeskPack.ts)'
      : 'the pack builder no longer forces aiStepEnabled to false: check the active pack',
  };
}
const ai = aiState();

const readyItem = (key: string) => readiness?.items.find((i) => i.key === key) ?? null;
/** From the live tracker, or from the newest written readiness report, or unknown. */
function fromReadiness(key: string, label: string): { done: boolean; note: string } {
  const live = readyItem(key);
  if (live) return { done: live.ready, note: `${live.detail} (live tracker)` };
  const row = readinessFile?.text.match(
    new RegExp(`^\\|\\s*${label}[^|]*\\|\\s*(\\*\\*No\\*\\*|Yes)\\s*\\|\\s*([^|]*)\\|`, 'm'),
  );
  if (row) return { done: row[1] === 'Yes', note: `${row[2]!.trim()} (${readinessFile!.file})` };
  return { done: false, note: 'No readiness report yet: run scripts/readiness-report.mjs' };
}

const waiting = (owner: string, note: string) => ({ done: false, owner, note });
const has = (p: string) => existsSync(join(root, p));

const loadRow = (id: string, item: string, scenario: string): LaunchRow => {
  const file = loadFiles
    .filter((f) => f.includes(`-load-${scenario}-staging`))
    .sort()
    .at(-1);
  return {
    id,
    item,
    done: !!file,
    owner: file ? undefined : 'Owner (R-13 staging project)',
    note: file ?? 'No staging load report; a local run is not evidence (HDP-30 P-04)',
  };
};

const sections: LaunchSection[] = [
  {
    id: 'blockers',
    title: '1. Launch blockers (organiser and legal)',
    rows: [
      {
        id: 'L-01',
        item: 'At least one published official support route',
        owner: 'Organisers and content approver',
        ...fromReadiness('support', 'Support routes published'),
      },
      {
        id: 'L-02',
        item: 'Published urgent-safety route',
        owner: 'Organisers and content approver',
        ...fromReadiness('safety', 'Urgent-safety route published'),
      },
      {
        id: 'L-03',
        item: 'Content owners and approver named',
        owner: 'Owner (OQ-25)',
        ...fromReadiness('owners', 'Content owners named'),
      },
      {
        id: 'L-04',
        item: 'Privacy notice and consent text approved',
        ...waiting('Owner and counsel', 'OQ-16: the notice text in the app is a placeholder'),
      },
      {
        id: 'L-05',
        item: 'Retention periods set',
        ...waiting('Owner', 'HQ-11: only the approved HQ-29 takeover purge exists; no other deletion job'),
      },
      {
        id: 'L-06',
        item: 'WhatsApp Business account verified, number live, templates approved',
        ...waiting('Owner', 'HQ-14: built against a mock; the channel stays closed without its secrets'),
      },
      {
        id: 'L-07',
        item: 'Owner decisions recorded (HQ-01, HQ-07, HQ-19)',
        ...waiting('Owner', `HQ-01: ${ai.evidence}; record HQ-19 in HDP-28`),
      },
      {
        id: 'L-08',
        item: 'Paid Supabase plan at the proven size, Realtime add-on, backups, spend settings',
        ...waiting('Owner', 'R-13: also blocks the load tests (N-01 to N-04a)'),
      },
      {
        id: 'L-09',
        item: 'Static fallback live; app fallback bundled; help numbers and safety route printed',
        done: false,
        owner: 'Repository owner (GitHub Pages) and the event team (printing)',
        note: `Printed card built by scripts/build-static-fallback.mjs (_site/print.html); drill HT-O06 ${
          resultOf(drills, 'HT-O06') ?? 'no record'
        }; Pages still to enable`,
      },
      {
        id: 'L-10',
        item: 'Owner signs acceptance of the single-point-of-failure risk (P-05)',
        ...waiting('Owner', 'Signature in section 5 of this checklist'),
      },
      {
        id: 'L-11',
        item: 'Backend readiness R-00 to R-11, R-13, R-15 and R-14 done, CI green',
        done: false,
        owner: 'Owner (R-13)',
        note: 'R-00 to R-12, R-14 and R-15 built (phases 1 to 5); R-13 is the paid project',
      },
    ],
  },
  {
    id: 'functional',
    title: '2. Functional acceptance',
    rows: [
      {
        id: 'A-01',
        item: 'Every Must requirement in HDP-02 has a passing test',
        ...waiting('Tech lead', 'Map HDP-02 Musts to tests by hand; the suite is green'),
      },
      {
        id: 'A-02',
        item: "Golden set meets the owner's thresholds on all channels",
        owner: 'Testing role and content approver',
        ...fromReadiness('golden', 'Golden set built and passing'),
      },
      {
        id: 'A-03',
        item: 'Same neutral reply for existence questions on public channels',
        done: allPass(security, ['HT-S05']),
        owner: 'Tech lead',
        note: `${states(security, ['HT-S05'])}${security ? ` (${security.file})` : ''}`,
      },
      {
        id: 'A-04',
        item: 'Help-request preview equals what is sent; secrets withheld',
        done: allPass(security, ['HT-S11', 'HT-S13']),
        owner: 'Tech lead',
        note: states(security, ['HT-S11', 'HT-S13']),
      },
      {
        id: 'A-05',
        item: 'Feedback accepts no free text',
        done: allPass(security, ['HT-S07']),
        owner: 'Tech lead',
        note: states(security, ['HT-S07']),
      },
      {
        id: 'A-06',
        item: 'Cross-event isolation',
        done: allPass(security, ['HT-S16']),
        owner: 'Tech lead',
        note: states(security, ['HT-S16']),
      },
      {
        id: 'A-07',
        item: 'Every enabled language has safety, contacts, disclosure, templates',
        done: allPass(security, ['HT-S10']),
        owner: 'Content approver',
        note: `English only at launch (OS-31); pack rules P5: ${states(security, ['HT-S10'])}`,
      },
    ],
  },
  {
    id: 'nonFunctional',
    title: '3. Non-functional acceptance',
    rows: [
      loadRow('N-01', 'HT-L1 sustained 3,000 active users', 'L1'),
      loadRow('N-02', 'HT-L2 burst 3,000 in flight', 'L2'),
      loadRow('N-03', 'HT-L3 WhatsApp burst', 'L3'),
      loadRow('N-04', 'HT-L4 failure under load', 'L4'),
      loadRow('N-04a', 'HT-L6 cold starts, connection-limit burst, log volume', 'L6'),
      {
        id: 'N-05',
        item: 'Security tests HT-S01 to HT-S14',
        done: allPass(
          security,
          Array.from({ length: 14 }, (_, i) => `HT-S${String(i + 1).padStart(2, '0')}`),
        ),
        owner: 'Tech lead',
        note: security ? `${security.file} (${security.date})` : 'No security report',
      },
      {
        id: 'N-06',
        item: 'Drills HT-O01 to HT-O07',
        done: allPass(drills, ['HT-O01', 'HT-O02', 'HT-O03', 'HT-O04', 'HT-O05', 'HT-O06', 'HT-O07']),
        owner: 'Owner (R-13 staging and spare project)',
        note: drills
          ? states(drills, ['HT-O01', 'HT-O02', 'HT-O03', 'HT-O04', 'HT-O05', 'HT-O06', 'HT-O07'])
          : 'No drill report',
      },
      {
        id: 'N-06a',
        item: 'Security tests HT-S15 to HT-S18',
        done: allPass(security, ['HT-S15', 'HT-S16', 'HT-S17', 'HT-S18']),
        owner: 'Tech lead',
        note: states(security, ['HT-S15', 'HT-S16', 'HT-S17', 'HT-S18']),
      },
      {
        id: 'N-06b',
        item: 'HDP-30 section 3 "no problems from the Help Desk" measures met',
        ...waiting('Tech lead', 'Needs the load reports (N-01 to N-04a) and the staging drills'),
      },
      {
        id: 'N-07',
        item: 'Accessibility checks on app and website widget',
        done: false,
        owner: 'Tester',
        note: `Contrast test in the suite (${
          has('apps/mobile/src/theme/contrast.test.ts') ? 'apps/mobile/src/theme/contrast.test.ts' : 'missing'
        }); screen-reader and text-scaling passes are manual`,
      },
      {
        id: 'N-08',
        item: 'Scan and health board working; alerts routed to named people',
        done: false,
        owner: 'Owner (HQ-17 names)',
        note: `Health board built (${
          has('apps/mobile/src/features/admin/components/HelpdeskHealthScreen.tsx')
            ? 'Help Desk health screen'
            : 'missing'
        }); who is on call is still open`,
      },
      {
        id: 'N-09',
        item: 'Backups restored once successfully',
        done: resultOf(drills, 'HT-O07') === 'PASS',
        owner: 'Owner (R-13)',
        note: `HT-O07 ${resultOf(drills, 'HT-O07') ?? 'no record'}`,
      },
    ],
  },
  { id: 'ai', title: '4. If an AI step is enabled (only after HQ-01)', rows: aiRows(ai.enabled, ai.evidence) },
];

const verdict = launchVerdict(sections);
const register = ownerActions(sections);
const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const date = new Date().toISOString();
const cell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|');

const md = [
  `# Launch checklist (HDP-26), ${date.slice(0, 10)}`,
  '',
  'Filled in by `scripts/launch-checklist.mts` from the evidence in this folder and the repository.',
  'A box is ticked only with the evidence named next to it. Sign the copy in section 5 when every',
  'mandatory box is ticked; a box marked N/A carries the reason and is never a blocker.',
  '',
  '| | |',
  '|---|---|',
  `| Date | ${date} |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')}${git('status', '--porcelain') ? ' (with uncommitted changes)' : ''} |`,
  `| Readiness source | ${readiness ? `live tracker at ${E.SUPABASE_URL}` : (readinessFile?.file ?? 'none')} |`,
  `| Security report | ${security?.file ?? 'none'} |`,
  `| Drill report | ${drills?.file ?? 'none'} |`,
  `| Load reports | ${loadFiles.length ? loadFiles.join(', ') : 'none'} |`,
  `| AI step | ${ai.enabled ? 'ON: section 4 applies' : 'off: section 4 is N/A'} (${cell(ai.evidence)}) |`,
  `| **Launch readiness** | **${verdict.launchReady ? 'READY' : 'NOT READY'}**: ${verdict.done} of ${
    verdict.total - verdict.notApplicable.length
  } mandatory boxes ticked, ${verdict.open.length} open, ${verdict.notApplicable.length} N/A |`,
  '',
  ...sections.flatMap((s) => [
    `## ${s.title}`,
    '',
    '| # | Item | Done | Owner | Evidence or reason |',
    '|---|---|---|---|---|',
    ...s.rows.map(
      (r) =>
        `| ${r.id} | ${cell(r.item)} | ${r.na ? 'N/A' : r.done ? '☑' : '☐'} | ${cell(
          r.na || r.done ? '—' : (r.owner ?? 'Unassigned'),
        )} | ${cell(r.note)} |`,
    ),
    '',
  ]),
  '## 5. Owner-action register',
  '',
  verdict.open.length
    ? 'Everything still open, by the person or team who has to act. The event cannot launch until every line is closed.'
    : 'Nothing is open: every mandatory box is ticked.',
  '',
  ...register.flatMap((o) => [
    `### ${o.owner} (${o.rows.length})`,
    '',
    '| # | Requirement | Evidence needed to close it | Status |',
    '|---|---|---|---|',
    ...o.rows.map((r) => `| ${r.id} | ${cell(r.item)} | ${cell(r.evidence)} | Open |`),
    '',
  ]),
  '## 6. Sign-off',
  '',
  `Sign only when the table above says **READY**. Today: **${verdict.launchReady ? 'READY' : 'NOT READY'}**.`,
  '',
  '| Role | Name | Date | Signature |',
  '|---|---|---|---|',
  ...['Owner', 'Tech lead', 'Content approver', 'Security owner'].map((r) => `| ${r} |  |  |  |`),
  '',
].join('\n');

mkdirSync(evidenceDir, { recursive: true });
const file = join(evidenceDir, `${date.slice(0, 10)}-launch-checklist.md`);
writeFileSync(file, md);
console.log(
  `${file}: ${verdict.launchReady ? 'READY' : 'NOT READY'} — ${verdict.open.length} mandatory box(es) open, ${
    verdict.notApplicable.length
  } N/A`,
);
for (const o of register) {
  console.log(`  ${o.owner}:`);
  for (const r of o.rows) console.log(`    ${r.id} ${r.item} — ${r.evidence}`);
}
process.exit(verdict.launchReady ? 0 : 1);
