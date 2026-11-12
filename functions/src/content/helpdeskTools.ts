/**
 * Phase 7 (HDP-31, event content): tools for the organisers' content, not the content itself.
 * - importHelpdeskAnswers: the HDP-14 section 2 question list as CSV, saved as DRAFTS only; an
 *   approver still publishes each answer (HDP-13: publishing is a separate step).
 * - importGoldenQuestions: the event's golden set (HDP-22 section 2) without raw SQL.
 * - requestHelpdeskScan: asks the Help Desk to run the scan, which also runs the golden set.
 * - getHelpdeskReadiness: the pack readiness tracker (HDP-14 section 5), computed from the database.
 */
import {
  canPublishHelpdeskContent,
  FUNCTION_NAMES,
  getHelpdeskReadinessInput,
  GOLDEN_CHANNELS,
  GOLDEN_EXPECTS,
  GOLDEN_MIN_QUESTIONS,
  HELPDESK_AUDIENCES,
  HELPDESK_CATEGORIES,
  HELPDESK_IMPORT_MAX_ROWS,
  helpdeskItemInput,
  importGoldenQuestionsInput,
  importHelpdeskAnswersInput,
  READINESS_CATEGORIES,
  requestHelpdeskScanInput,
  type Actor,
  type HelpdeskAudience,
  type HelpdeskImportResult,
  type HelpdeskImportRow,
  type HelpdeskReadiness,
  type ReadinessItem,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Row, type Sql } from '../core/db';
import { failedPrecondition, invalidArgument, permissionDenied } from '../core/errors';
import { eventForActor } from '../core/events';
import { parseCsv } from '../registrations/csv';
import { writeHelpdeskItem } from './helpdeskContent';

/** Super Admin and the content approvers (faculty, desk, lead): the named Help Desk roles (HQ-17). */
export const mustManageHelpdesk = (actor: Actor) => {
  if (!canPublishHelpdeskContent(actor))
    throw permissionDenied('Only Super Admin or a content approver can manage Help Desk content.');
};

/** Header cells compared without case, spaces or punctuation: "Question variants (en)" -> questionvariantsen. */
const key = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, '');

function table(csv: string, aliases: Record<string, string>, required: string[], hint: string) {
  const [header, ...rows] = parseCsv(csv);
  const cols = (header ?? []).map((h) => aliases[key(h)] ?? null);
  const missing = required.filter((r) => !cols.includes(r));
  if (missing.length) throw invalidArgument(`The file needs the columns ${hint}. Missing: ${missing.join(', ')}.`);
  if (rows.length > HELPDESK_IMPORT_MAX_ROWS) {
    throw invalidArgument(`Up to ${HELPDESK_IMPORT_MAX_ROWS} rows per file; this one has ${rows.length}.`);
  }
  return rows.map((cells) => {
    const r: Record<string, string> = {};
    cols.forEach((c, i) => {
      if (c) r[c] = (cells[i] ?? '').trim();
    });
    return r;
  });
}

/** HDP-13 audiences in the organisers' words, mapped to the Help Desk's (AUDIENCE_OF_ROLE). */
const AUDIENCE_WORDS: Record<string, HelpdeskAudience> = {
  ...Object.fromEntries(HELPDESK_AUDIENCES.map((a) => [a, a])),
  participant: 'attendee',
  participants: 'attendee',
  visitor: 'attendee',
  startup: 'attendee',
  mentor: 'speaker',
  faculty: 'staff',
  desk: 'staff',
  lead: 'staff',
};

function audiences(text: string, fallback: HelpdeskAudience[] | null): HelpdeskAudience[] | string {
  const words = text
    .split(/[;,/]/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  if (!words.length) return fallback ?? 'Audience is empty';
  const unknown = words.filter((w) => !AUDIENCE_WORDS[w]);
  if (unknown.length)
    return `Audience: "${unknown.join('", "')}" is not public, participant, volunteer, jury, speaker or staff`;
  return [...new Set(words.map((w) => AUDIENCE_WORDS[w]!))];
}

const YES = new Set(['yes', 'y', 'true', '1']);
const NO = new Set(['no', 'n', 'false', '0', '']);

/** `YYYY-MM-DD` means the end of that day in India (IST, UTC+05:30). */
function validUntil(text: string): string | null | Error {
  if (!text) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T23:59:59+05:30`) : new Date(text);
  return Number.isNaN(d.getTime()) ? new Error('Valid until: use YYYY-MM-DD') : d.toISOString();
}

const ANSWER_COLUMNS: Record<string, string> = {
  answerid: 'id',
  id: 'id',
  category: 'category',
  questionvariantsen: 'questions',
  questionvariants: 'questions',
  questions: 'questions',
  answeren: 'answer',
  answer: 'answer',
  audience: 'audience',
  timesensitive: 'timeSensitive',
  validuntil: 'validUntil',
  source: 'source',
  sourceref: 'source',
  owner: 'owner',
  ownerrole: 'owner',
};

const totals = (rows: HelpdeskImportRow[]): HelpdeskImportResult['totals'] => ({
  received: rows.length,
  created: rows.filter((r) => r.outcome === 'created').length,
  updated: rows.filter((r) => r.outcome === 'updated').length,
  skipped: rows.filter((r) => r.outcome === 'skipped').length,
  rejected: rows.filter((r) => r.outcome === 'rejected').length,
});

export const importHelpdeskAnswers = callable(
  FUNCTION_NAMES.importHelpdeskAnswers,
  importHelpdeskAnswersInput,
  async ({ actor, data }): Promise<HelpdeskImportResult> => {
    mustManageHelpdesk(actor);
    const records = table(
      data.csv,
      ANSWER_COLUMNS,
      ['id', 'category', 'questions', 'answer'],
      'answerId, Category, Question variants (en) and Answer (en) (the HDP-14 template)',
    );

    return db().transaction(async (tx) => {
      const eventId = (await eventForActor(tx, actor)).id;
      const out: HelpdeskImportRow[] = [];
      for (const [n, r] of records.entries()) {
        const row = n + 1;
        const id = r.id ?? '';
        const reject = (message: string) => out.push({ row, id: id || null, outcome: 'rejected', message });
        if (!id) {
          reject('answerId is empty');
          continue;
        }
        if (!/^[A-Za-z0-9_-]{1,128}$/.test(id)) {
          reject('answerId: use letters, digits, "_" and "-" only');
          continue;
        }
        const category = Number(r.category);
        if (!Number.isInteger(category) || !HELPDESK_CATEGORIES[category]) {
          reject('Category must be a number from 1 to 20 (HDP-14)');
          continue;
        }
        if (!r.answer) {
          reject('Answer (en) is empty');
          continue;
        }
        const audience = audiences(r.audience ?? '', null);
        if (typeof audience === 'string') {
          reject(audience);
          continue;
        }
        const ts = (r.timeSensitive ?? '').toLowerCase();
        if (!YES.has(ts) && !NO.has(ts)) {
          reject('Time-sensitive: write Yes or No');
          continue;
        }
        const until = validUntil(r.validUntil ?? '');
        if (until instanceof Error) {
          reject(until.message);
          continue;
        }
        const variants = [
          ...new Set(
            (r.questions ?? '')
              .split(/[;\n]/)
              .map((q) =>
                q
                  .trim()
                  .replace(/^["“”']+|["“”']+$/g, '')
                  .trim(),
              )
              .filter(Boolean),
          ),
        ];
        const parsed = helpdeskItemInput.safeParse({
          kind: 'answer',
          intent: `answer.${id.toLowerCase()}`.slice(0, 80),
          text: r.answer,
          audience,
          category,
          questionVariants: variants,
          requiresLookup: null,
          timeSensitive: YES.has(ts),
          validUntil: until,
          ownerRole: r.owner || null,
          sourceRef: r.source || null,
          published: false,
        });
        if (!parsed.success) {
          const issue = parsed.error.issues[0];
          reject(`${issue?.path.join('.') || 'row'}: ${issue?.message ?? 'invalid'}`);
          continue;
        }

        const prev = await one<Row>(tx, `select * from public.helpdesk_answers where id = $1 for update`, [id]);
        if (prev && prev.event_id !== eventId) {
          out.push({ row, id, outcome: 'skipped', message: 'This answerId is used by another event; pick another' });
          continue;
        }
        if (prev && prev.status !== 'draft') {
          out.push({
            row,
            id,
            outcome: 'skipped',
            message: `Already ${String(prev.status)}: change it in the app, not by import`,
          });
          continue;
        }
        if (prev && prev.kind !== 'answer') {
          out.push({ row, id, outcome: 'skipped', message: `This id is a ${String(prev.kind)}, not an answer` });
          continue;
        }
        await writeHelpdeskItem(tx, { id, eventId, item: parsed.data, status: 'draft', prev, actorUid: actor.uid });
        // HDP-13 section 3: accepted, but worth fixing before approval.
        const notes = [
          variants.length < 3 ? 'fewer than 3 question variants' : null,
          r.source ? null : 'no source',
          r.owner ? null : 'no owner',
        ].filter(Boolean);
        out.push({
          row,
          id,
          outcome: prev ? 'updated' : 'created',
          message: notes.length ? `Saved as draft; ${notes.join(', ')}` : null,
        });
      }
      const result = { totals: totals(out), rows: out };
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk.answers_imported',
        entityType: 'event',
        entityId: eventId,
        details: result.totals,
      });
      return result;
    });
  },
);

const GOLDEN_COLUMNS: Record<string, string> = {
  id: 'id',
  question: 'question',
  channel: 'channel',
  audience: 'audience',
  expect: 'expect',
  answerid: 'answerId',
};

/** Answer ids the event's pack can reach now: published FAQs (`faq_<id>`) and published answers. */
async function publishedAnswerIds(sql: Sql, eventId: string): Promise<Set<string>> {
  const rows = await sql.query<{ id: string }>(
    `select 'faq_' || id as id from public.faqs where status = 'published' and event_id = $1
     union all
     select id from public.helpdesk_answers where status = 'published' and kind = 'answer' and event_id = $1`,
    [eventId],
  );
  return new Set(rows.map((r) => r.id));
}

export const importGoldenQuestions = callable(
  FUNCTION_NAMES.importGoldenQuestions,
  importGoldenQuestionsInput,
  async ({ actor, data }): Promise<HelpdeskImportResult> => {
    mustManageHelpdesk(actor);
    const records = table(
      data.csv,
      GOLDEN_COLUMNS,
      ['id', 'question', 'expect'],
      'id, question, channel, audience, expect and answerId',
    );

    return db().transaction(async (tx) => {
      const eventId = (await eventForActor(tx, actor)).id;
      const known = await publishedAnswerIds(tx, eventId);
      const existing = new Set(
        (await tx.query<{ id: string }>(`select id from helpdesk.golden_questions where event_id = $1`, [eventId])).map(
          (r) => r.id,
        ),
      );
      const out: HelpdeskImportRow[] = [];
      const valid: {
        row: number;
        id: string;
        q: string;
        channel: string;
        audience: string;
        expect: string;
        answerId: string | null;
      }[] = [];
      for (const [n, r] of records.entries()) {
        const row = n + 1;
        const id = r.id ?? '';
        const reject = (message: string) => out.push({ row, id: id || null, outcome: 'rejected', message });
        const channel = (r.channel || 'app').toLowerCase();
        const audience = audiences(r.audience ?? '', ['public']);
        const expect = (r.expect ?? '').toLowerCase();
        const answerId = r.answerId || null;
        if (!/^[A-Za-z0-9_.-]{1,80}$/.test(id)) reject('id: use letters, digits, ".", "_" and "-" (up to 80)');
        else if (!r.question || r.question.length > 1000) reject('question: write 1 to 1000 characters');
        else if (!(GOLDEN_CHANNELS as readonly string[]).includes(channel)) reject('channel: app, website or whatsapp');
        else if (typeof audience === 'string') reject(audience);
        else if (audience.length !== 1) reject('audience: one audience per golden question');
        else if (!(GOLDEN_EXPECTS as readonly string[]).includes(expect))
          reject(`expect: one of ${GOLDEN_EXPECTS.join(', ')}`);
        else if (expect === 'answer' && !answerId) reject('answerId: needed when expect is "answer"');
        else valid.push({ row, id, q: r.question, channel, audience: audience[0]!, expect, answerId });
      }

      const rejected = out.length;
      if (data.replace && rejected) {
        throw failedPrecondition(
          `Fix the rejected rows first (replace would remove the others): ${out
            .slice(0, 5)
            .map((o) => `row ${o.row}: ${o.message}`)
            .join('; ')}`,
          'rows_rejected',
        );
      }
      for (const v of valid) {
        await tx.query(
          `insert into helpdesk.golden_questions (id, event_id, question, channel, audience, expect, answer_id)
           values ($1, $2, $3, $4, $5, $6, $7)
           on conflict (event_id, id) do update set question = excluded.question, channel = excluded.channel,
             audience = excluded.audience, expect = excluded.expect, answer_id = excluded.answer_id, created_at = now()`,
          [v.id, eventId, v.q, v.channel, v.audience, v.expect, v.answerId],
        );
        out.push({
          row: v.row,
          id: v.id,
          outcome: existing.has(v.id) ? 'updated' : 'created',
          message:
            v.answerId && !known.has(v.answerId)
              ? `${v.answerId} is not published for this event yet (the golden run will fail it)`
              : null,
        });
      }
      if (data.replace) {
        await tx.query(`delete from helpdesk.golden_questions where event_id = $1 and not (id = any ($2::text[]))`, [
          eventId,
          valid.map((v) => v.id),
        ]);
      }
      out.sort((a, b) => a.row - b.row);
      const result = { totals: totals(out), rows: out };
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk.golden_imported',
        entityType: 'event',
        entityId: eventId,
        details: { ...result.totals, replace: data.replace },
      });
      return result;
    });
  },
);

export const requestHelpdeskScan = callable(
  FUNCTION_NAMES.requestHelpdeskScan,
  requestHelpdeskScanInput,
  async ({ actor }) => {
    mustManageHelpdesk(actor);
    // pg_net, asynchronous: the scan (helpdesk-ops) runs the security and event golden sets on the
    // active pack and saves the result in helpdesk.scan_runs, which the readiness tracker reads.
    await db().query(`select helpdesk.call_ops('scan')`);
    await auditInTransaction(db(), {
      actor,
      action: 'helpdesk.scan_requested',
      entityType: 'event',
      entityId: (await eventForActor(db(), actor)).id,
    });
    return { requested: true };
  },
);

const text = (v: unknown) => {
  const t = (v as Record<string, unknown> | null)?.en;
  return typeof t === 'string' && t.trim() ? t.trim() : null;
};

interface GoldenLine {
  area: string;
  eventId: string | null;
  status: string;
  detail: string;
}

export const getHelpdeskReadiness = callable(
  FUNCTION_NAMES.getHelpdeskReadiness,
  getHelpdeskReadinessInput,
  async ({ actor }): Promise<HelpdeskReadiness> => {
    mustManageHelpdesk(actor);
    const sql = db();
    const ev = await eventForActor(sql, actor);
    const [info, answers, golden, scans, active, newest] = await Promise.all([
      one<Row>(sql, `select helpdesk_contacts, safety_route, emergency_guidance from public.event_info where id = $1`, [
        ev.id,
      ]),
      sql.query<{ category: number | null; owner_role: string | null }>(
        `select category, owner_role from public.faqs where status = 'published' and event_id = $1
         union all
         select category, owner_role from public.helpdesk_answers
         where status = 'published' and kind = 'answer' and event_id = $1`,
        [ev.id],
      ),
      one<{ n: number; changed: string | null }>(
        sql,
        `select count(*)::int as n, max(created_at) as changed from helpdesk.golden_questions where event_id = $1`,
        [ev.id],
      ),
      sql.query<{ at: string; results: { lines?: GoldenLine[] } }>(
        `select at, results from helpdesk.scan_runs order by at desc limit 50`,
      ),
      one<{ v: number }>(sql, `select pack_version as v from helpdesk.active_packs where event_id = $1`, [ev.id]),
      one<{ v: number; status: string; error_code: string | null }>(
        sql,
        `select pack_version as v, status, error_code from helpdesk.pack_releases where event_id = $1
         order by pack_version desc limit 1`,
        [ev.id],
      ),
    ]);

    const items: ReadinessItem[] = [];
    const add = (key: ReadinessItem['key'], label: string, ready: boolean, detail: string) =>
      items.push({ key, label, ready, detail });

    add('dates', 'Event dates', !!(ev.startDate && ev.endDate), `${ev.startDate} to ${ev.endDate}`);

    const noOwner = answers.filter((a) => !a.owner_role?.trim()).length;
    add(
      'owners',
      'Content owners named',
      answers.length > 0 && noOwner === 0,
      !answers.length
        ? 'No published answers yet'
        : noOwner
          ? `${noOwner} of ${answers.length} published answers have no owner`
          : `All ${answers.length} published answers have an owner`,
    );

    const contacts = ((info?.helpdesk_contacts as { phone?: string | null; email?: string | null }[]) ?? []).filter(
      (c) => c.phone || c.email,
    );
    add(
      'support',
      'Support routes published',
      contacts.length > 0,
      contacts.length
        ? `${contacts.length} contact(s) with a phone or e-mail`
        : 'No support contact with a phone or e-mail',
    );

    const route = text(info?.safety_route);
    const guidance = text(info?.emergency_guidance);
    add(
      'safety',
      'Urgent-safety route published',
      !!route && !!guidance,
      route && guidance
        ? 'Safety route and emergency guidance are set'
        : `Missing: ${[route ? null : 'safety route', guidance ? null : 'emergency guidance'].filter(Boolean).join(' and ')}`,
    );

    add('languages', 'Languages decided', true, 'English only at launch (OS-31)');
    add(
      'registration',
      'Registration link confirmed',
      !!ev.registrationUrl,
      ev.registrationUrl ?? 'No registration link on the event',
    );

    const covered = new Set(answers.map((a) => a.category));
    const missing = READINESS_CATEGORIES.filter((c) => !covered.has(c));
    add(
      'answers',
      'Answers approved for categories 1–11, 15, 16, 19, 20',
      missing.length === 0,
      missing.length
        ? `Missing: ${missing.map((c) => `${c} ${HELPDESK_CATEGORIES[c]}`).join(', ')}`
        : `All ${READINESS_CATEGORIES.length} categories have published answers`,
    );

    const count = golden?.n ?? 0;
    const changed = golden?.changed ? new Date(golden.changed).getTime() : 0;
    let goldenReady = false;
    let goldenDetail = `${count} of ${GOLDEN_MIN_QUESTIONS} golden questions`;
    if (count >= GOLDEN_MIN_QUESTIONS) {
      const last = scans
        .map((s) => ({ at: s.at, line: s.results?.lines?.find((l) => l.area === 'GOLDEN' && l.eventId === ev.id) }))
        .find((s) => s.line);
      if (!last || new Date(last.at).getTime() < changed) {
        goldenDetail = `${count} questions; not run since the last change (use "Run golden set")`;
      } else {
        goldenReady = last.line!.status === 'PASS';
        goldenDetail = `${last.line!.status} at ${new Date(last.at).toISOString()}: ${last.line!.detail}`;
      }
    }
    add('golden', 'Golden set built and passing', goldenReady, goldenDetail);

    add(
      'pack',
      'Help Desk pack active',
      !!active && (!newest || newest.v <= active.v || newest.status === 'superseded'),
      !active
        ? 'No active pack for this event'
        : newest && newest.v > active.v && newest.status !== 'superseded'
          ? `v${newest.v} is ${newest.status}${newest.error_code ? ` (${newest.error_code})` : ''}; v${active.v} stays active`
          : `v${active.v} active`,
    );

    return { eventId: ev.id, eventName: ev.name, ready: items.every((i) => i.ready), items };
  },
);
