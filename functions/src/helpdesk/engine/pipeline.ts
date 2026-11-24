/**
 * The answer ladder (HDP-07): stages run in a fixed order and stop at the first reliable answer.
 * Stages never call each other; this file is the only place that sequences them (HDP-24 section 4).
 * Every stage result is counted with its code; a request that failed somewhere leaves one row with
 * its trace ID. No message text or lookup result is ever recorded.
 */
import type { HelpdeskMode } from '@isf/shared/src/helpdesk/modes';
import type { PackAnswerItem } from '@isf/shared/src/helpdesk/pack';
import { LIMITS, thresholdsFor } from '../config';
import type { Counters } from '../ops/counters';
import type { HelpdeskPorts, HelpdeskRequest, Identity, Level, LoadedPack, Outcome, Reply } from '../types';
import { resolveIdentity } from './s02-identity';
import { selectEvent } from './s03-event';
import { checkSafety, publishedContacts } from './s04-safety';
import { stripSecrets } from './s05-secrets';
import { byId, labelOf, match } from './s06-matcher';
import { search } from './s07-search';
import { searchSchedule } from './s07-search/schedule';
import { fillTemplate, type LookupBreaker } from './s08-lookup';
import { aiStep } from './s09-ai';
import { audienceAllows, classifyInput, isExpired, leaksPersonalData, publishedTokens } from './s10-guard';
import { handoverAvailable, sendHelpRequest } from './s11-handover';
import { wording } from './s12-delivery/wording';

export interface EngineDeps {
  ports: HelpdeskPorts;
  packs: { get(eventId: string): Promise<LoadedPack | null> };
  /** The running mode (HDP-11 section 4), switched by the on-call team during an incident. */
  modes: { get(eventId: string): Promise<HelpdeskMode> };
  counters: Counters;
  breaker: LookupBreaker;
  now: () => Date;
}

const PARAGRAPH = String.fromCharCode(10, 10);

/** Codes that mean something went wrong for this request; each leaves a failure row. */
const FAILURE_CODES = new Set([
  'EVENT_UNKNOWN',
  'EVENT_ARCHIVED',
  'DB_UNREACHABLE',
  'SAFETY_ROUTE_MISSING',
  'INDEX_MISSING',
  'LOOKUP_TIMEOUT',
  'LOOKUP_ERROR',
  'GUARD_PII_BLOCKED',
  'AUDIENCE_MISMATCH',
  'HELPREQ_FAILED',
  'INTERNAL',
]);

const published = new WeakMap<LoadedPack, ReturnType<typeof publishedTokens>>();
const tokensOf = (pack: LoadedPack) => {
  let t = published.get(pack);
  if (!t) published.set(pack, (t = publishedTokens(pack)));
  return t;
};

class RequestTrace {
  readonly codes: { stage: string; code: string }[] = [];
  rec(stage: string, code: string): void {
    this.codes.push({ stage, code });
  }
}

export async function handle(req: HelpdeskRequest, deps: EngineDeps): Promise<Reply> {
  const started = deps.now().getTime();
  const trace = new RequestTrace();
  let pack: LoadedPack | null = null;
  let reply: Reply;
  try {
    const event = await selectEvent(deps.packs, req.eventId);
    trace.rec('S3', event.code);
    pack = event.pack;
    reply = await run(req, deps, trace, pack);
  } catch {
    trace.rec('PL', 'INTERNAL');
    reply = baseReply(req, pack, 'error', 'NONE', wording(pack, 'error'));
  }
  finish(req, deps, trace, pack, reply, deps.now().getTime() - started);
  return reply;
}

function baseReply(req: HelpdeskRequest, pack: LoadedPack | null, outcome: Outcome, level: Level, text: string): Reply {
  return {
    traceId: req.traceId,
    eventId: req.eventId,
    packVersion: pack?.packVersion ?? null,
    outcome,
    level,
    text,
    safety: null,
    secretWarning: null,
    answerId: null,
    source: null,
    choices: [],
    suggestions: [],
    handover: { available: false, suggested: false },
    handoverText: null,
    contacts: publishedContacts(pack),
  };
}

function suggestionsFor(pack: LoadedPack, audience: string) {
  const lang = pack.body.event.defaultLanguage;
  return pack.body.quickPrompts
    .filter((q) => audienceAllows(q.audience, audience) && q.text[lang])
    .slice(0, 3)
    .map((q) => ({ id: q.id, label: q.text[lang]! }));
}

async function run(
  req: HelpdeskRequest,
  deps: EngineDeps,
  trace: RequestTrace,
  pack: LoadedPack | null,
): Promise<Reply> {
  // S3 event: only the selected event's pack (G-RT-05); recorded by the caller.
  if (!pack) return baseReply(req, null, 'error', 'NONE', wording(null, 'error'));

  // S2 identity: from the verified token only.
  const who = await resolveIdentity(deps.ports, req.channel, req.token, req.eventId);
  trace.rec('S2', who.code);
  const identity = who.identity;
  // The mode is read per request from the worker's 30-second cache; a failed read keeps the last one.
  const mode = await deps.modes.get(req.eventId);
  const ctx: Ctx = { req, deps, trace, pack, identity, mode, lang: pack.body.event.defaultLanguage };

  switch (req.action.type) {
    case 'start': {
      // Truthful disclosure first (HR-A-07, D-017c), and the safety route on screen from the start (HR-S-02).
      trace.rec('S12', 'START');
      const text = [wording(pack, 'disclosure'), wording(pack, 'greeting')].filter(Boolean).join(PARAGRAPH);
      const lang = ctx.lang;
      return {
        ...baseReply(req, pack, 'greeting', 'NONE', text),
        safety: {
          route: pack.body.contacts.safetyRoute[lang] ?? null,
          guidance: pack.body.contacts.emergencyGuidance[lang] ?? null,
          contacts: publishedContacts(pack),
        },
        suggestions: suggestionsFor(pack, identity.audience),
        handover: { available: handoverAvailable(pack, req.channel, identity), suggested: false },
      };
    }
    case 'feedback': {
      if (!pack.body.answers.some((a) => a.answerId === (req.action as { answerId: string }).answerId)) {
        return baseReply(req, pack, 'error', 'NONE', wording(pack, 'error'));
      }
      deps.counters.feedbackGiven(req.eventId, req.action.answerId, req.action.reason);
      return baseReply(req, pack, 'feedback_recorded', 'NONE', '');
    }
    case 'handover':
      return handover(ctx, req.action);
    case 'choose': {
      const a = byId(req.action.answerId, pack, identity.audience);
      if (a) return answerReply(ctx, a, 'L1');
      const c = pack.body.content.find((x) => x.id === (req.action as { answerId: string }).answerId);
      if (c && audienceAllows(c.audience, identity.audience)) return contentReply(ctx, c.id);
      return notFound(ctx, 'none');
    }
    case 'ask':
      return ask(ctx, req.action.text);
  }
}

interface Ctx {
  req: HelpdeskRequest;
  deps: EngineDeps;
  trace: RequestTrace;
  pack: LoadedPack;
  identity: Identity;
  mode: HelpdeskMode;
  lang: string;
}

/**
 * "Contacts only" (HDP-11 section 4, HDP-23 P6): nothing from the pack is answered. The safety
 * block and the secret warning are still attached by the caller, and the contacts and the safety
 * route are on every reply already.
 */
function contactsOnly(ctx: Ctx): Reply {
  const { req, pack, lang } = ctx;
  ctx.trace.rec('S12', 'MODE_CONTACTS_ONLY');
  return {
    ...baseReply(req, pack, 'unavailable', 'NONE', wording(pack, 'unavailable')),
    safety: {
      route: pack.body.contacts.safetyRoute[lang] ?? null,
      guidance: pack.body.contacts.emergencyGuidance[lang] ?? null,
      contacts: publishedContacts(pack),
    },
  };
}

async function ask(ctx: Ctx, rawText: string): Promise<Reply> {
  const { pack, identity, trace, req, deps } = ctx;
  const t = thresholdsFor(pack.body.protectedSettings);

  // S4 safety first (L0); the ladder continues after it.
  const safety = checkSafety(rawText, pack);
  trace.rec('S4', safety.code);

  // S5 secrets: removed before any later stage sees the text.
  const secrets = stripSecrets(rawText);
  trace.rec('S5', secrets.found ? 'SECRET_SUSPECTED' : 'PASS');
  const text = secrets.text;

  const withExtras = (r: Reply): Reply => ({
    ...r,
    safety: safety.block,
    secretWarning: secrets.found ? wording(pack, 'secret_warning') : null,
  });

  // S10 (input side): manipulation and always-refused topics never reach the matcher.
  const verdict = classifyInput(text);
  if (verdict.kind === 'refusal') {
    trace.rec('S10', `REFUSED_${verdict.code}`);
    return withExtras(baseReply(req, pack, 'refusal', 'GUARD', wording(pack, 'refusal')));
  }
  if (verdict.kind === 'off_topic') {
    trace.rec('S10', 'OFF_TOPIC');
    return withExtras({
      ...baseReply(req, pack, 'off_topic', 'GUARD', wording(pack, 'off_topic')),
      suggestions: suggestionsFor(pack, identity.audience),
    });
  }

  if (!text) {
    // Only a secret, or only safety words: the safety block and warning are the reply.
    trace.rec('S6', 'NO_MATCH');
    return withExtras(await notFound(ctx, 'none'));
  }

  // Contacts only (HDP-11 section 4): the guards above still run; nothing from the pack is answered.
  if (ctx.mode === 'contacts_only') {
    const only = contactsOnly(ctx);
    // A real safety block wins; otherwise the route is the reply, so it is never dropped here.
    return { ...withExtras(only), safety: safety.block ?? only.safety };
  }

  // S6 matcher (L1).
  const canLookup = req.channel === 'app' && identity.signedIn;
  const m = match(text, pack, identity.audience, t, canLookup);
  if (m.kind === 'match') {
    trace.rec('S6', 'PASS');
    return withExtras(await answerReply(ctx, m.answer, 'L1'));
  }
  if (m.kind === 'ambiguous') {
    trace.rec('S6', 'AMBIGUOUS');
    return withExtras({
      ...baseReply(req, pack, 'choose', 'L1', wording(pack, 'choose')),
      choices: m.options.map((a) => ({ id: a.answerId, label: labelOf(a, ctx.lang) })),
    });
  }
  trace.rec('S6', 'NO_MATCH');

  // Predefined only (HDP-11 section 4, FM-13): L1 answers and the contacts, no search and no AI.
  if (ctx.mode === 'predefined_only') {
    trace.rec('S12', 'MODE_PREDEFINED_ONLY');
    return withExtras(await notFound(ctx, 'none'));
  }

  // S7 search (L2).
  const s = search(text, pack, identity.audience, t);
  if (s.kind === 'hit') {
    trace.rec('S7', 'PASS');
    if (s.hit.kind === 'answer') {
      const a = pack.body.answers.find((x) => x.answerId === s.hit.ref)!;
      return withExtras(await answerReply(ctx, a, 'L2'));
    }
    return withExtras(contentReply(ctx, s.hit.ref));
  }
  if (s.kind === 'choices') {
    trace.rec('S7', 'AMBIGUOUS');
    return withExtras({
      ...baseReply(req, pack, 'choose', 'L2', wording(pack, 'choose')),
      choices: s.hits.map((h) => ({ id: h.ref, label: choiceLabel(ctx, h.ref, h.kind) })),
    });
  }
  // Still S7 (L2, approved content): the published schedule answers "when / where is X" that no answer
  // or article covers. Recorded instead of the search's own code, so an answered question is no failure.
  const sched = searchSchedule(text, pack, deps.now());
  if (sched.kind === 'hit') {
    trace.rec('S7', 'SCHEDULE');
    return withExtras(scheduleReply(ctx, sched.text));
  }
  trace.rec('S7', s.code);

  // S9 AI (L4): switched off.
  trace.rec('S9', aiStep(pack).code);

  return withExtras(await notFound(ctx, s.topic));
}

function choiceLabel(ctx: Ctx, ref: string, kind: 'answer' | 'content'): string {
  if (kind === 'answer') {
    const a = ctx.pack.body.answers.find((x) => x.answerId === ref);
    return a ? labelOf(a, ctx.lang) : ref;
  }
  const c = ctx.pack.body.content.find((x) => x.id === ref);
  const text = c?.text[ctx.lang] ?? ref;
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}

async function notFound(ctx: Ctx, topic: string): Promise<Reply> {
  const { req, pack, identity } = ctx;
  ctx.deps.counters.miss(req.eventId, req.channel, topic);
  const available = handoverAvailable(pack, req.channel, identity);
  return {
    ...baseReply(req, pack, 'not_found', 'L5', wording(pack, 'not_published')),
    suggestions: suggestionsFor(pack, identity.audience),
    handover: { available, suggested: available && req.misses + 1 >= LIMITS.missesBeforeHandover },
  };
}

/** A schedule answer: published sessions only, "as of" the pack it came from (G-OUT-03). */
function scheduleReply(ctx: Ctx, text: string): Reply {
  return finishOutput(ctx, {
    ...baseReply(ctx.req, ctx.pack, 'answer', 'L2', text),
    source: { ref: 'schedule', kind: 'content', updatedAt: ctx.pack.builtAt, asOf: ctx.pack.builtAt },
  });
}

function contentReply(ctx: Ctx, ref: string): Reply {
  const c = ctx.pack.body.content.find((x) => x.id === ref)!;
  if (isExpired(c.validUntil, ctx.deps.now())) return guardReply(ctx, 'EXPIRED', 'not_found');
  const text = c.text[ctx.lang] ?? Object.values(c.text)[0] ?? '';
  return finishOutput(ctx, {
    ...baseReply(ctx.req, ctx.pack, 'answer', 'L2', text),
    source: { ref: c.id, kind: 'content', updatedAt: c.updatedAt, asOf: c.validUntil ? c.updatedAt : null },
  });
}

async function answerReply(ctx: Ctx, a: PackAnswerItem, level: Level): Promise<Reply> {
  const { req, pack, identity, trace, deps } = ctx;
  const base = { answerId: a.answerId };
  // G-RT-01: personal lookups only for signed-in app users; the same neutral reply for everyone else.
  // This comes first: it reveals nothing, whoever the answer is written for.
  if (a.requiresLookup && (req.channel !== 'app' || !identity.signedIn || !identity.token)) {
    trace.rec('S8', 'PUBLIC_CHANNEL');
    return { ...baseReply(req, pack, 'sign_in', level, wording(pack, 'sign_in')), ...base };
  }
  // G-OUT-01 again at the output, in case an upstream bug picked an item for another audience.
  if (!audienceAllows(a.audience, identity.audience)) return guardReply(ctx, 'AUDIENCE_MISMATCH', 'error');
  if (isExpired(a.validUntil, deps.now())) return guardReply(ctx, 'EXPIRED', 'not_found');

  if (a.requiresLookup && identity.token) {
    if (!pack.body.features.personalLookupsApp || ctx.mode !== 'normal') {
      trace.rec('S8', ctx.mode === 'normal' ? 'LOOKUPS_OFF' : `MODE_${ctx.mode.toUpperCase()}`);
      return { ...baseReply(req, pack, 'unavailable', 'L3', wording(pack, 'unavailable')), ...base };
    }
    const out = await deps.breaker.call(deps.ports, identity.token, a.requiresLookup, req.eventId);
    if (out.kind === 'denied') {
      trace.rec('S8', 'LOOKUP_DENIED');
      return { ...baseReply(req, pack, 'no_record', 'L3', wording(pack, 'no_record')), ...base };
    }
    if (out.kind === 'failed') {
      trace.rec('S8', out.code);
      return { ...baseReply(req, pack, 'unavailable', 'L3', wording(pack, 'unavailable')), ...base };
    }
    trace.rec('S8', 'PASS');
    const template = a.answer[ctx.lang];
    if (!template) {
      trace.rec('S8', 'TEMPLATE_MISSING_LANG');
      return { ...baseReply(req, pack, 'unavailable', 'L3', wording(pack, 'unavailable')), ...base };
    }
    const filled = fillTemplate(template, out.result.fields);
    return finishOutput(
      ctx,
      {
        ...baseReply(req, pack, 'answer', 'L3', filled.text),
        ...base,
        source: { ref: a.answerId, kind: 'lookup', updatedAt: a.updatedAt, asOf: out.result.asOf },
      },
      filled.values,
    );
  }

  const text = a.answer[ctx.lang] ?? Object.values(a.answer).find((x) => !!x) ?? null;
  if (!text) return guardReply(ctx, 'NO_TEXT', 'not_found');
  return finishOutput(ctx, {
    ...baseReply(req, pack, 'answer', level, text),
    ...base,
    // G-OUT-03: time-sensitive answers carry their "as of" time.
    source: { ref: a.answerId, kind: 'answer', updatedAt: a.updatedAt, asOf: a.timeSensitive ? a.updatedAt : null },
  });
}

function guardReply(ctx: Ctx, code: string, outcome: 'error' | 'not_found'): Reply {
  ctx.trace.rec('S10', code);
  return outcome === 'not_found'
    ? {
        ...baseReply(ctx.req, ctx.pack, 'not_found', 'GUARD', wording(ctx.pack, 'not_published')),
        suggestions: suggestionsFor(ctx.pack, ctx.identity.audience),
      }
    : baseReply(ctx.req, ctx.pack, 'error', 'GUARD', wording(ctx.pack, 'error'));
}

/** S10 output side: the personal-data scan runs on every answer before it leaves (G-OUT-02, G-RT-02). */
function finishOutput(ctx: Ctx, reply: Reply, ownValues: string[] = []): Reply {
  if (leaksPersonalData(reply.text, { channel: ctx.req.channel, published: tokensOf(ctx.pack), ownValues })) {
    return guardReply(ctx, 'GUARD_PII_BLOCKED', 'error');
  }
  ctx.trace.rec('S10', 'PASS');
  return reply;
}

async function handover(ctx: Ctx, action: Extract<HelpdeskRequest['action'], { type: 'handover' }>): Promise<Reply> {
  const { req, pack, identity, trace, deps } = ctx;
  if (!handoverAvailable(pack, req.channel, identity)) {
    trace.rec('S11', 'ROUTE_UNAVAILABLE');
    return baseReply(req, pack, 'unavailable', 'NONE', wording(pack, 'unavailable'));
  }
  const available = { available: true, suggested: false };
  // S5 on the description too: the preview shows exactly what will be sent, codes removed (A-04, D-014f).
  const cleaned = stripSecrets(action.description);
  trace.rec('S5', cleaned.found ? 'SECRET_SUSPECTED' : 'PASS');
  const warning = cleaned.found ? wording(pack, 'secret_warning') : null;
  if (!action.confirm || !action.operationId) {
    trace.rec('S11', 'PREVIEW');
    return {
      ...baseReply(req, pack, 'handover_preview', 'NONE', wording(pack, 'handover')),
      handover: available,
      handoverText: cleaned.text,
      secretWarning: warning,
    };
  }
  if (cleaned.text.length < 5) {
    trace.rec('S11', 'PREVIEW');
    return {
      ...baseReply(req, pack, 'handover_preview', 'NONE', wording(pack, 'handover')),
      handover: available,
      handoverText: cleaned.text,
      secretWarning: warning,
    };
  }
  const sent = await sendHelpRequest(deps.ports, identity.token!, {
    operationId: action.operationId,
    description: cleaned.text,
    traceId: req.traceId,
  });
  trace.rec('S11', sent.kind === 'sent' ? 'PASS' : sent.code);
  return sent.kind === 'sent'
    ? { ...baseReply(req, pack, 'handover_sent', 'NONE', wording(pack, 'handover_sent')), handover: available }
    : { ...baseReply(req, pack, 'handover_failed', 'NONE', wording(pack, 'handover_failed')), handover: available };
}

/** S12 delivery bookkeeping: count every stage code, the answer served, and failures. */
function finish(
  req: HelpdeskRequest,
  deps: EngineDeps,
  trace: RequestTrace,
  pack: LoadedPack | null,
  reply: Reply,
  ms: number,
) {
  const c = deps.counters;
  for (const { stage, code } of trace.codes) c.count(req.eventId, stage, code, req.channel, reply.level);
  c.count(req.eventId, 'S12', reply.outcome.toUpperCase(), req.channel, reply.level, ms);
  if (reply.answerId && reply.outcome === 'answer') {
    c.answer(req.eventId, reply.answerId, reply.level, req.channel, pack?.body.event.defaultLanguage ?? 'en');
  }
  const failed = trace.codes.find((x) => FAILURE_CODES.has(x.code));
  const row = {
    traceId: req.traceId,
    eventId: req.eventId,
    channel: req.channel,
    packVersion: pack?.packVersion ?? null,
  };
  if (failed) c.fail({ ...row, stage: failed.stage, code: failed.code });
  else c.ok({ ...row, stage: 'S12' });
}
