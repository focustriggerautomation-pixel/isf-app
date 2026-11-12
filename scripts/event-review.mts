#!/usr/bin/env node
/**
 * Phase 10 (HDP-31, after the event): the review document, the phase's exit criterion
 * (HDP-15 "after the event", HDP-23 section 4). Reads `getEventReview` and writes the document;
 * it changes nothing and deletes nothing.
 *
 * Env: SUPABASE_URL, SUPABASE_ANON_KEY, ADMIN_TOKEN (Super Admin or a content approver), RUN_BY.
 * Usage: npx tsx scripts/event-review.mts
 * Writes docs/helpdesk/evidence/<date>-event-review.md.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HELPDESK_PLAYBOOK_LABELS } from '@isf/shared/src/helpdesk/incidents';
import { APPROVED_DELETION_JOBS, type EventReview } from '@isf/shared/src/helpdesk/review';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const E = process.env;
const missing = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'ADMIN_TOKEN'].filter((n) => !E[n]);
if (missing.length) {
  console.error(`missing env: ${missing.join(', ')}`);
  process.exit(2);
}

const res = await fetch(`${E.SUPABASE_URL!.replace(/\/+$/, '')}/functions/v1/api`, {
  method: 'POST',
  headers: {
    'content-type': 'application/json',
    apikey: E.SUPABASE_ANON_KEY!,
    authorization: `Bearer ${E.ADMIN_TOKEN}`,
  },
  body: JSON.stringify({ name: 'getEventReview', data: {} }),
});
const body = (await res.json().catch(() => ({}))) as { data?: EventReview; error?: unknown };
if (!res.ok || !body.data) {
  console.error(`review not read: ${res.status} ${JSON.stringify(body.error ?? body)}`);
  process.exit(2);
}
const r = body.data;

const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
const cell = (s: unknown) => String(s ?? '').replace(/\|/g, '\\|');
const pct = (n: number) => (r.totals.asked ? `${Math.round((n / r.totals.asked) * 100)}%` : '—');
const open = r.incidents.filter((i) => i.status !== 'reviewed');

const md = [
  `# Event review: ${r.eventName}`,
  '',
  `Written by \`scripts/event-review.mts\` from what the Help Desk counted. It deletes nothing, and`,
  "proposes no retention period: those are the owner's to approve (HQ-11).",
  '',
  '| | |',
  '|---|---|',
  `| Event | ${cell(r.eventName)} (${r.eventId}), ${r.startDate} to ${r.endDate} |`,
  `| Written | ${r.generatedAt} |`,
  `| Code version | ${git('rev-parse', '--short', 'HEAD')} |`,
  `| Run by | ${E.RUN_BY ?? git('config', 'user.name')} |`,
  '',
  '## 1. What the Help Desk did',
  '',
  '| Measure | Count | Share |',
  '|---|---|---|',
  `| Questions asked | ${r.totals.asked} | |`,
  `| Answered | ${r.totals.answered} | ${pct(r.totals.answered)} |`,
  `| Nothing published to answer | ${r.totals.notFound} | ${pct(r.totals.notFound)} |`,
  `| Refused (manipulation, other people's data, advice) | ${r.totals.refused} | ${pct(r.totals.refused)} |`,
  `| Safety route shown | ${r.totals.safety} | ${pct(r.totals.safety)} |`,
  `| Handed to a person | ${r.totals.handovers} | ${pct(r.totals.handovers)} |`,
  '',
  r.byChannel.length
    ? `By channel: ${r.byChannel.map((c) => `${c.channel} ${c.asked}`).join(', ')}.`
    : 'No questions recorded.',
  '',
  '## 2. What to write before the next event',
  '',
  r.unmatched.length
    ? 'Topics people asked that nothing answered, most asked first. Each one is a candidate answer (HDP-14).'
    : 'Nothing went unanswered.',
  '',
  ...(r.unmatched.length
    ? [
        '| Topic | Channels | Times asked |',
        '|---|---|---|',
        ...r.unmatched.map((u) => `| ${cell(u.topic)} | ${cell(u.channel)} | ${u.count} |`),
        '',
      ]
    : []),
  ...(r.feedback.length
    ? [
        'Answers people marked as wrong or out of date:',
        '',
        '| Answer | Reason | Times |',
        '|---|---|---|',
        ...r.feedback.map((f) => `| ${cell(f.answerId)} | ${cell(f.reason)} | ${f.count} |`),
        '',
      ]
    : []),
  '## 3. Most used answers',
  '',
  ...(r.topAnswers.length
    ? ['| Answer | Times |', '|---|---|', ...r.topAnswers.map((a) => `| ${cell(a.answerId)} | ${a.count} |`), '']
    : ['None recorded.', '']),
  '## 4. Incidents',
  '',
  r.incidents.length
    ? `${r.incidents.length} incident(s); ${open.length} without a blameless review (HDP-23 section 4).`
    : 'No incidents recorded.',
  '',
  ...(r.incidents.length
    ? [
        '| Started | Playbook | Severity | Status | What happened | Review |',
        '|---|---|---|---|---|---|',
        ...r.incidents.map(
          (i) =>
            `| ${i.startedAt.slice(0, 16).replace('T', ' ')} | ${cell(HELPDESK_PLAYBOOK_LABELS[i.playbook])} | ${
              i.severity
            } | ${i.status} | ${cell(i.summary)} | ${cell(i.review ?? '**missing**')} |`,
        ),
        '',
      ]
    : []),
  '## 5. Modes and scans',
  '',
  ...(r.modeSwitches.length
    ? [
        '| When | Mode | Was | Reason |',
        '|---|---|---|---|',
        ...r.modeSwitches.map(
          (m) => `| ${m.at.slice(0, 16).replace('T', ' ')} | ${m.mode} | ${m.previous} | ${cell(m.reason)} |`,
        ),
        '',
      ]
    : ['The Help Desk stayed in normal mode.', '']),
  `Last ${r.scans.length} scan(s): ${
    r.scans.length
      ? r.scans
          .map(
            (s) =>
              `${s.at.slice(0, 16).replace('T', ' ')} ${s.overall}${s.failing.length ? ` (${s.failing.join(', ')})` : ''}`,
          )
          .join('; ')
      : 'none'
  }.`,
  '',
  '## 6. Retention register (nothing deleted)',
  '',
  `The only deletion job in the database is ${APPROVED_DELETION_JOBS.join(', ')} (approved, HQ-29). Everything`,
  'below is still held and waits for the owner to approve a period (HQ-11, HDP-08 section 7).',
  '',
  '| Store | Personal data | Rows | Oldest | What it holds | Waiting on |',
  '|---|---|---|---|---|---|',
  ...r.retention.map(
    (t) =>
      `| \`${t.table}\` | ${t.personalData ? 'yes' : 'no'} | ${t.rows} | ${
        t.oldest ? t.oldest.slice(0, 10) : '—'
      } | ${cell(t.holds)} | ${cell(t.decision)} |`,
  ),
  '',
  '## 7. Decisions for the next event',
  '',
  '- Write answers for the topics in section 2 and add a golden question for each.',
  '- Check every answer in section 3 is still true for the next event.',
  `- ${open.length ? `Finish the ${open.length} blameless review(s) in section 4.` : 'All incidents are reviewed.'}`,
  '- Owner: approve the retention periods in section 6 (HQ-11), then the deletion jobs can be built.',
  '',
].join('\n');

const dir = join(root, 'docs', 'helpdesk', 'evidence');
mkdirSync(dir, { recursive: true });
const file = join(dir, `${new Date().toISOString().slice(0, 10)}-event-review.md`);
writeFileSync(file, md);
console.log(
  `${file}: ${r.totals.asked} questions, ${r.unmatched.length} topics to write, ${r.incidents.length} incident(s)`,
);
