/**
 * Phase 10 (HDP-31, after the event): the review and the retention register, in one read.
 *
 * The review is built from what the Help Desk already counted (HDP-21): how many questions were
 * asked and answered, the answers people reached, the topics nothing answered (the to-write list
 * for the next event, HDP-15), feedback, the incidents and their reviews (HDP-23 section 4), every
 * mode switch and the scan history.
 *
 * The retention register lists each store, how much is in it and which owner decision it waits
 * for. It deletes nothing and proposes no period: the HDP-08 periods are HQ-11's to approve, and
 * the only approved deletion job is the WhatsApp takeover purge (HQ-29).
 */
import {
  FUNCTION_NAMES,
  getEventReviewInput,
  type EventReview,
  type HelpdeskIncident,
  type RetentionRow,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, type Row, type Sql } from '../core/db';
import { eventForActor } from '../core/events';
import { toIncident } from './helpdeskEventDays';
import { mustManageHelpdesk } from './helpdeskTools';

/** Stores that outlive the event, in the order the owner will read them (HDP-08, HDP-18). */
const STORES: { table: string; holds: string; personalData: boolean; at: string; decision: string }[] = [
  {
    table: 'helpdesk.conversations',
    holds: 'One row per conversation: channel, audience and a user reference. No message text.',
    personalData: true,
    at: 'last_activity_at',
    decision: 'HQ-11: how long a conversation record is kept after the event',
  },
  {
    table: 'helpdesk.wa_takeovers',
    holds: 'Staff takeovers: number hash, who held it, when it closed. Content already deleted by the purge.',
    personalData: true,
    at: 'requested_at',
    decision: 'HQ-29 approved for the content (deleted within 24 hours of close, or 7 days); HQ-11 for the metadata',
  },
  {
    table: 'helpdesk.wa_sessions',
    holds: 'WhatsApp verification state per number hash: no name, no message text.',
    personalData: true,
    at: 'updated_at',
    decision: 'HQ-11: how long a verified number stays verified after the event',
  },
  {
    table: 'helpdesk.wa_inbound',
    holds: 'Delivery bookkeeping per Meta message id and number hash. No message text.',
    personalData: true,
    at: 'received_at',
    decision: 'HQ-11',
  },
  {
    table: 'helpdesk.failures',
    holds: 'Trace id, stage and code of failed requests (HDP-24). No message text.',
    personalData: false,
    at: 'at',
    decision: 'HQ-11: how long the fault trail is kept for audits',
  },
  {
    table: 'helpdesk.stage_counters',
    holds: 'Counts per minute, stage and code. Numbers only.',
    personalData: false,
    at: 'minute',
    decision: 'HQ-11: counters are the only record of what the event looked like; keep or summarise',
  },
  {
    table: 'helpdesk.unmatched_counts',
    holds: 'Topics nothing answered, with counts. Topic words only, no question text.',
    personalData: false,
    at: 'hour',
    decision: 'HQ-11: needed to improve the next event',
  },
  {
    table: 'helpdesk.wa_takeover_messages',
    holds: 'Staff takeover message text, encrypted. The approved purge empties it within 24 hours of close.',
    personalData: true,
    at: 'created_at',
    decision: 'HQ-29 approved (helpdesk.wa_takeover_purge); nothing further to decide',
  },
  {
    table: 'helpdesk.wa_outbound',
    holds: 'Outgoing WhatsApp messages: number and body encrypted, cleared once sent or failed.',
    personalData: true,
    at: 'created_at',
    decision: 'HQ-11: how long the send record (without content) is kept',
  },
  {
    table: 'helpdesk.rate_buckets',
    holds: 'Rate-limit counters per hashed key and time window. No personal data; grows with use.',
    personalData: false,
    at: 'window_start',
    decision: 'HQ-11: these can be dropped as soon as their window has passed',
  },
  {
    table: 'helpdesk.answer_counts',
    holds: 'How often each answer was used, per hour. Numbers only.',
    personalData: false,
    at: 'hour',
    decision: 'HQ-11: keep or summarise',
  },
  {
    table: 'helpdesk.feedback_counts',
    holds: 'Feedback per answer and reason, per hour. Numbers only, no free text (D-017b).',
    personalData: false,
    at: 'hour',
    decision: 'HQ-11: keep or summarise',
  },
  {
    table: 'helpdesk.scan_runs',
    holds: 'Scan reports (HDP-21). Areas, statuses and detail lines; no personal data.',
    personalData: false,
    at: 'at',
    decision: 'HQ-11: how long health history is kept',
  },
  {
    table: 'public.helpdesk_incidents',
    holds: "The event-day incident log and its reviews (HDP-23). The team's own words; no message text.",
    personalData: false,
    at: 'started_at',
    decision: 'HQ-11: incidents are the event record; keep for the review, then decide',
  },
  {
    table: 'helpdesk.abuse_events',
    holds: 'Rule hits per user reference (hashed), for the guard rules.',
    personalData: true,
    at: 'at',
    decision: 'HQ-11',
  },
];

async function retentionRegister(sql: Sql): Promise<RetentionRow[]> {
  const out: RetentionRow[] = [];
  for (const s of STORES) {
    // Table and column names come from the list above, never from a request.
    const r = await sql.query<{ n: number; oldest: string | null }>(
      `select count(*)::int as n, min(${s.at})::text as oldest from ${s.table}`,
    );
    out.push({
      table: s.table,
      holds: s.holds,
      personalData: s.personalData,
      rows: Number(r[0]?.n ?? 0),
      oldest: r[0]?.oldest ?? null,
      decision: s.decision,
    });
  }
  return out;
}

export const getEventReview = callable(
  FUNCTION_NAMES.getEventReview,
  getEventReviewInput,
  async ({ actor, data }): Promise<EventReview> => {
    mustManageHelpdesk(actor);
    const sql = db();
    const ev = await eventForActor(sql, actor);
    const id = ev.id;

    const [stages, answers, unmatched, feedback, incidents, switches, scans, retention] = await Promise.all([
      sql.query<{ stage: string; code: string; channel: string; level: string; count: number }>(
        `select stage, code, channel, level, sum(count)::int as count from helpdesk.stage_counters
         where event_id = $1 group by stage, code, channel, level`,
        [id],
      ),
      sql.query<{ answer_id: string; count: number }>(
        `select answer_id, sum(count)::int as count from helpdesk.answer_counts
         where event_id = $1 group by answer_id order by count desc, answer_id limit $2`,
        [id, data.top],
      ),
      sql.query<{ topic: string; channels: string; count: number }>(
        `select topic, string_agg(distinct channel, ', ' order by channel) as channels, sum(count)::int as count
         from helpdesk.unmatched_counts where event_id = $1 group by topic order by count desc, topic limit $2`,
        [id, data.top],
      ),
      sql.query<{ answer_id: string; reason: string; count: number }>(
        `select answer_id, reason, sum(count)::int as count from helpdesk.feedback_counts
         where event_id = $1 group by answer_id, reason order by count desc, answer_id`,
        [id],
      ),
      sql.query<Row>(`select * from public.helpdesk_incidents where event_id = $1 order by started_at desc limit 200`, [
        id,
      ]),
      sql.query<{ at: string; details: { mode?: string; previous?: string; reason?: string } }>(
        `select at, details from public.audit_logs
         where action = 'helpdesk.mode_set' and entity_id = $1 order by at desc limit 100`,
        [id],
      ),
      sql.query<{ at: string; overall: string; results: { lines?: { area: string; status: string }[] } }>(
        `select at, overall, results from helpdesk.scan_runs order by at desc limit 20`,
      ),
      retentionRegister(sql),
    ]);

    // S12 carries the reply outcome, uppercased (pipeline.ts), one row per request. Only the
    // outcomes of a question count as "asked": a greeting, a feedback click or a WhatsApp rate
    // limit is not a question, and `error` is a fault, counted but never called answered.
    const QUESTION = new Set([
      'ANSWER',
      'CHOOSE',
      'NOT_FOUND',
      'REFUSAL',
      'OFF_TOPIC',
      'SIGN_IN',
      'UNAVAILABLE',
      'NO_RECORD',
      'SECRET_WARNING',
      'MODE_CONTACTS_ONLY',
      'MODE_PREDEFINED_ONLY',
    ]);
    const s12 = stages.filter((s) => s.stage === 'S12' && QUESTION.has(s.code));
    const outcome = (...codes: string[]) =>
      s12.filter((s) => codes.includes(s.code)).reduce((n, s) => n + Number(s.count), 0);
    const sum = (f: (s: (typeof stages)[number]) => boolean) =>
      stages.filter(f).reduce((n, s) => n + Number(s.count), 0);
    const asked = s12.reduce((n, s) => n + Number(s.count), 0);

    const byChannel = new Map<string, number>();
    for (const s of s12) byChannel.set(s.channel, (byChannel.get(s.channel) ?? 0) + Number(s.count));

    return {
      eventId: id,
      eventName: ev.name,
      startDate: ev.startDate,
      endDate: ev.endDate,
      generatedAt: new Date().toISOString(),
      totals: {
        asked,
        // CHOOSE offers the answers it matched, so it is counted with the answers it came from.
        answered: outcome('ANSWER', 'CHOOSE'),
        notFound: outcome('NOT_FOUND'),
        refused: outcome('REFUSAL', 'OFF_TOPIC'),
        safety: sum((s) => s.stage === 'S4' && s.code === 'SAFETY_ROUTE_SHOWN'),
        handovers: sum((s) => s.stage === 'S11' && s.code === 'PASS'),
      },
      byChannel: [...byChannel]
        .map(([channel, a]) => ({ channel, asked: a }))
        .sort((x, y) => y.asked - x.asked || x.channel.localeCompare(y.channel)),
      topAnswers: answers.map((a) => ({ answerId: a.answer_id, count: Number(a.count) })),
      unmatched: unmatched.map((u) => ({ topic: u.topic, channel: u.channels, count: Number(u.count) })),
      feedback: feedback.map((f) => ({ answerId: f.answer_id, reason: f.reason, count: Number(f.count) })),
      incidents: incidents.map(toIncident) as HelpdeskIncident[],
      modeSwitches: switches.map((s) => ({
        at: new Date(s.at).toISOString(),
        mode: String(s.details?.mode ?? ''),
        previous: String(s.details?.previous ?? ''),
        reason: String(s.details?.reason ?? ''),
      })),
      scans: scans.map((s) => ({
        at: new Date(s.at).toISOString(),
        overall: s.overall,
        failing: (s.results?.lines ?? []).filter((l) => l.status === 'FAIL').map((l) => l.area),
      })),
      retention,
    };
  },
);
