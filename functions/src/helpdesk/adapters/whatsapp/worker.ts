/**
 * WhatsApp channel work (HDP-09 section 4): store first, answer in the background, send within Meta's
 * rate, sweep anything a stopped worker left. Public information only, after OTP verification; the
 * WhatsApp path never calls the lookup function (OS-27, OS-35, HT-S18): it always uses channel
 * "whatsapp" with no user token, so the engine can only give public answers.
 */
import type { HelpdeskTemplateKey } from '@isf/shared/src/helpdesk/pack';
import { LIMITS } from '../../config';
import { handle, type EngineDeps } from '../../engine/pipeline';
import { wording } from '../../engine/s12-delivery/wording';
import type { HelpdeskAction, LoadedPack, Reply, WaInbound, WhatsAppPorts } from '../../types';
import {
  listMessage,
  otpTemplate,
  textMessage,
  type GraphClient,
  type IncomingMessage,
  type OutgoingMessage,
} from './meta';
import {
  OTP_RULES,
  canSendCode,
  emptySession,
  hasPendingCode,
  isLocked,
  isVerified,
  looksLikeCode,
  sessionEnd,
  withCodeChecked,
  withCodeSent,
} from './otp';
import { decrypt, encrypt, newCode, numberHash, otpHash } from './secure';

export interface WhatsAppConfig {
  /** WHATSAPP_APP_SECRET (webhook signatures) and WHATSAPP_VERIFY_TOKEN (the one-time GET check). */
  appSecret: string;
  verifyToken: string;
  /** HELPDESK_NUMBER_SECRET (number and code hashes) and HELPDESK_WA_KEY (encryption, base64 32 bytes). */
  numberSecret: string;
  key: CryptoKey;
  graph: GraphClient;
  /** The approved authentication template (HQ-26). */
  otpTemplate: { name: string; language: string };
  /**
   * HELPDESK_WA_EVENT_ID pins one event; empty means the number follows the current event (R-07,
   * one current event, owner decision 7 Nov 2026). The "which event?" step is not needed then (HD-11).
   */
  eventId: string;
  /** HD-27: codes per number per day and across all numbers per hour; defaults in OTP_RULES. */
  otpLimits?: { perNumberPerDay: number; globalPerHour: number };
}

const CURRENT_EVENT_TTL_MS = 60_000;

/** The config with the event to use now: the pinned one, or the current event (cached 60 s per worker). */
export function followCurrentEvent(
  cfg: WhatsAppConfig,
  ports: Pick<WhatsAppPorts, 'currentEventId'>,
): () => Promise<WhatsAppConfig> {
  let cached: { id: string; at: number } | null = null;
  return async () => {
    if (cfg.eventId) return cfg;
    if (!cached || Date.now() - cached.at > CURRENT_EVENT_TTL_MS) {
      const id = await ports.currentEventId().catch(() => cached?.id ?? null);
      cached = { id: id ?? '-', at: Date.now() };
    }
    return { ...cfg, eventId: cached.id };
  };
}

export interface WhatsAppDeps {
  ports: WhatsAppPorts & { rateHit(key: string, windowSeconds: number, limit: number): Promise<boolean> };
  engine: EngineDeps;
  cfg: WhatsAppConfig;
  now?: () => Date;
}

interface Payload {
  from: string;
  text: string | null;
  choiceId: string | null;
}

/** Webhook side: store each new message (encrypted) and return the ones to process now (not re-deliveries). */
export async function storeIncoming(
  deps: WhatsAppDeps,
  messages: IncomingMessage[],
  traceId: string,
): Promise<Omit<WaInbound, 'attempts'>[]> {
  const fresh: Omit<WaInbound, 'attempts'>[] = [];
  for (const m of messages) {
    const payload = await encrypt(
      deps.cfg.key,
      JSON.stringify({ from: m.from, text: m.text, choiceId: m.choiceId } satisfies Payload),
    );
    const row = { metaMessageId: m.id, numberHash: await numberHash(deps.cfg.numberSecret, m.from), payload, traceId };
    if (await deps.ports.waStoreInbound(row)) fresh.push(row);
  }
  return fresh;
}

const asOfLabel = (iso: string, timeZone: string) =>
  new Intl.DateTimeFormat('en-GB', {
    timeZone,
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));

/** List row that asks for staff (HR-H-01: when asked, after a failed match, outside authority, on a problem). */
export const HUMAN_ROW = { id: 'human', label: 'Talk to a person' };
const HUMAN_ROUTE_OUTCOMES = new Set([
  'greeting',
  'not_found',
  'refusal',
  'sign_in',
  'unavailable',
  'no_record',
  'error',
]);
const ASKS_FOR_PERSON =
  /^\s*(?:(?:talk|speak|chat) (?:to|with) )?(?:a |an )?(?:person|human|agent|staff|someone|real person)\s*[.!?]*\s*$/i;

/** A picked "Talk to a person" row, or a message that only asks for a person. */
export const wantsPerson = (p: { text: string | null; choiceId: string | null }) =>
  p.choiceId === HUMAN_ROW.id || (!!p.text && ASKS_FOR_PERSON.test(p.text));

/** An engine reply as WhatsApp messages: safety block first, then the answer, then choices as a list. */
export function toWhatsApp(reply: Reply, pack: LoadedPack | null): OutgoingMessage[] {
  const out: OutgoingMessage[] = [];
  if (reply.safety) {
    const contacts = reply.safety.contacts.map((c) => [c.label, c.phone, c.email].filter(Boolean).join(' '));
    const block = [reply.safety.route, reply.safety.guidance, ...contacts].filter(Boolean).join('\n');
    if (block) out.push(textMessage(block));
  }
  const tz = pack?.body.event.timezone ?? 'UTC';
  const lines = [
    reply.text,
    reply.source?.asOf ? `(${asOfLabel(reply.source.asOf, tz)})` : '',
    reply.secretWarning ?? '',
  ].filter(Boolean);
  const body = lines.join('\n\n') || wording(pack, 'not_published');
  const options = reply.choices.length
    ? reply.choices.map((c) => ({ id: `ans:${c.id}`, label: c.label }))
    : reply.suggestions.map((s) => ({ id: `ask:${s.id}`, label: s.label }));
  const rows = HUMAN_ROUTE_OUTCOMES.has(reply.outcome) ? [...options.slice(0, 9), HUMAN_ROW] : options;
  out.push(rows.length ? listMessage(body, 'Options', rows) : textMessage(body));
  return out;
}

/** A picked list row back into an engine action: an answer choice or a quick prompt's question. */
function actionFor(p: Payload, pack: LoadedPack | null): HelpdeskAction {
  if (p.choiceId?.startsWith('ans:')) return { type: 'choose', answerId: p.choiceId.slice(4) };
  if (p.choiceId?.startsWith('ask:')) {
    const prompt = pack?.body.quickPrompts.find((q) => q.id === p.choiceId!.slice(4));
    const text = prompt?.text[pack!.body.event.defaultLanguage];
    if (text) return { type: 'ask', text };
  }
  return { type: 'ask', text: p.text?.trim() || '' };
}

/** Process one claimed message: verification first, then public answers (L0, L1, L2, L5 only). */
export async function processInbound(deps: WhatsAppDeps, item: Omit<WaInbound, 'attempts'>): Promise<void> {
  const now = deps.now?.() ?? new Date();
  const { ports, cfg, engine } = deps;
  let p: Payload;
  try {
    p = JSON.parse(await decrypt(cfg.key, item.payload)) as Payload;
  } catch {
    engine.counters.fail({
      traceId: item.traceId,
      eventId: cfg.eventId,
      channel: 'whatsapp',
      stage: 'S1',
      code: 'PAYLOAD_UNREADABLE',
      packVersion: null,
    });
    await ports.waFinishInbound(item.metaMessageId, 'failed');
    return;
  }
  const pack = await engine.packs.get(cfg.eventId);
  const say = (key: HelpdeskTemplateKey) => textMessage(wording(pack, key));
  let session = (await ports.waGetSession(item.numberHash)) ?? emptySession(item.numberHash);
  const messages: OutgoingMessage[] = [];
  const count = (code: string) => engine.counters.count(cfg.eventId, 'S1', code, 'whatsapp');
  // What staff read for a picked list row or a message without text (image, voice note).
  const asStored = () =>
    p.text ??
    (p.choiceId === HUMAN_ROW.id
      ? '[asked to talk to a person]'
      : p.choiceId
        ? `[picked option ${p.choiceId}]`
        : '[message without text]');

  // STOP and START are honoured at once, in any state, and confirmed (HDP-18 section 4, CF-08).
  const keyword = p.text?.trim().toUpperCase();
  if (keyword === 'STOP' || keyword === 'START') {
    await ports.waSetOptOut(item.numberHash, keyword === 'STOP');
    count(keyword === 'STOP' ? 'WA_OPTED_OUT' : 'WA_OPTED_IN');
    await ports.waEnqueue(
      await encrypt(cfg.key, p.from),
      await encrypt(cfg.key, JSON.stringify(say(keyword === 'STOP' ? 'wa_opted_out' : 'wa_opted_in'))),
    );
    await ports.waFinishInbound(item.metaMessageId, 'answered');
    return;
  }

  // G-IN-02, HT-S08: per-number message limit, counted in the database so it holds across workers.
  // STOP and START above are never limited. A flooding number is slowed (no reply, nothing stored), never penalised; others are unaffected.
  if (!(await ports.rateHit(`wa-num:${item.numberHash.slice(0, 32)}`, 60, LIMITS.ratePerMinute).catch(() => true))) {
    count('WA_RATE_LIMITED');
    await ports.waFinishInbound(item.metaMessageId, 'answered');
    return;
  }

  // Staff takeover (HR-H-04): content is stored, encrypted, only while a takeover is open (HQ-29).
  const takeover = await ports.waTakeoverOpen(item.numberHash);
  if (takeover) {
    await ports.waTakeoverAddIn(takeover.id, await encrypt(cfg.key, asStored()));
    if (takeover.status === 'active') {
      // A member of staff has the conversation: the bot stays silent.
      count('WA_TAKEOVER_SILENT');
      await ports.waFinishInbound(item.metaMessageId, 'answered');
      return;
    }
  }

  if (isLocked(session, now)) {
    count('WA_LOCKED');
    messages.push(say('wa_locked'));
  } else if (isVerified(session, now) && wantsPerson(p)) {
    // Only verified numbers can ask for staff. No promise of a response time (HR-H-05).
    if (!takeover) {
      const opened = await ports.waTakeoverRequest(cfg.eventId, item.numberHash, await encrypt(cfg.key, p.from));
      if (opened.created) await ports.waTakeoverAddIn(opened.id, await encrypt(cfg.key, asStored()));
    }
    count('WA_TAKEOVER_REQUESTED');
    messages.push(say('wa_takeover_requested'));
  } else if (isVerified(session, now)) {
    const reply = await handle(
      {
        traceId: item.traceId,
        channel: 'whatsapp',
        eventId: cfg.eventId,
        token: null,
        action: actionFor(p, pack),
        misses: 0,
      },
      engine,
    );
    messages.push(...toWhatsApp(reply, pack));
  } else if (looksLikeCode(p.text) && hasPendingCode(session, now)) {
    const correct = (await otpHash(cfg.numberSecret, item.numberHash, p.text!.trim())) === session.otpHash;
    const end = sessionEnd(
      pack?.body.event.endDate ?? now.toISOString().slice(0, 10),
      pack?.body.event.timezone ?? 'UTC',
      now,
    );
    const checked = withCodeChecked(session, correct, end, now);
    session = checked.session;
    count(`WA_OTP_${checked.result.toUpperCase()}`);
    if (checked.result === 'verified') {
      messages.push(say('wa_verified'));
      const start = await handle(
        {
          traceId: item.traceId,
          channel: 'whatsapp',
          eventId: cfg.eventId,
          token: null,
          action: { type: 'start' },
          misses: 0,
        },
        engine,
      );
      messages.push(...toWhatsApp(start, pack));
    } else {
      messages.push(say(checked.result === 'locked' ? 'wa_locked' : 'wa_code_wrong'));
    }
  } else if (hasPendingCode(session, now)) {
    // HD-28: a code is still valid, so ask for it again rather than sending (and paying for) another.
    count('WA_OTP_PENDING');
    messages.push(say('wa_verify_prompt'));
  } else if (
    !canSendCode(session, now, cfg.otpLimits?.perNumberPerDay) ||
    !(await ports.rateHit('wa-otp-global', 3600, cfg.otpLimits?.globalPerHour ?? OTP_RULES.maxGlobalSendsPerHour))
  ) {
    count('WA_OTP_LIMIT');
    messages.push(say('wa_locked'));
  } else {
    // No answers before verification (HDP-09 section 4.4): send a code, say so, and stop.
    const code = newCode();
    session = withCodeSent(session, await otpHash(cfg.numberSecret, item.numberHash, code), now);
    count('WA_OTP_SENT');
    messages.push(otpTemplate(cfg.otpTemplate.name, cfg.otpTemplate.language, code));
    messages.push(say('wa_verify_prompt'));
  }

  await ports.waPutSession(session);
  const to = await encrypt(cfg.key, p.from);
  // Bodies are stored encrypted too, and cleared once sent (migration 20261109000000).
  for (const m of messages) await ports.waEnqueue(to, await encrypt(cfg.key, JSON.stringify(m)));
  await ports.waFinishInbound(item.metaMessageId, 'answered');
}

export const MAX_SEND_ATTEMPTS = 5;
/** Per worker, well under Meta's 80 messages per second per number (shortcut: not a global limit). */
const SEND_GAP_MS = 25;

/** Send queued replies; retry with back-off on rate limits and server errors (FM-10). */
export async function sendQueued(
  deps: WhatsAppDeps,
  limit: number,
): Promise<{ sent: number; retried: number; failed: number }> {
  const result = { sent: 0, retried: 0, failed: 0 };
  const batch = await deps.ports.waClaimOutbound(limit);
  for (const item of batch) {
    let to: string;
    let message: OutgoingMessage;
    try {
      to = await decrypt(deps.cfg.key, item.toNumber);
      message = JSON.parse(await decrypt(deps.cfg.key, item.body)) as OutgoingMessage;
    } catch {
      await deps.ports.waMarkOutbound(item.id, 'failed');
      result.failed++;
      continue;
    }
    const r = await deps.cfg.graph.send(to, message);
    if (r.ok) {
      await deps.ports.waMarkOutbound(item.id, 'sent');
      result.sent++;
    } else if (r.retry && item.attempts < MAX_SEND_ATTEMPTS) {
      deps.engine.counters.count(
        deps.cfg.eventId,
        'S12',
        r.status === 429 ? 'WA_RATE_LIMITED' : 'WA_SEND_RETRY',
        'whatsapp',
      );
      await deps.ports.waMarkOutbound(item.id, 'queued');
      result.retried++;
    } else {
      deps.engine.counters.fail({
        traceId: `wa-out-${item.id}`,
        eventId: deps.cfg.eventId,
        channel: 'whatsapp',
        stage: 'S12',
        code: 'WA_SEND_FAILED',
        packVersion: null,
      });
      await deps.ports.waMarkOutbound(item.id, 'failed');
      result.failed++;
    }
    await new Promise((r2) => setTimeout(r2, SEND_GAP_MS));
  }
  return result;
}

/** The sweeper: re-process messages left queued or processing for over 60 seconds. */
export async function sweep(deps: WhatsAppDeps): Promise<number> {
  const stale = await deps.ports.waClaimStale(60, 50);
  for (const item of stale) {
    if (item.attempts > MAX_SEND_ATTEMPTS) {
      deps.engine.counters.fail({
        traceId: item.traceId,
        eventId: deps.cfg.eventId,
        channel: 'whatsapp',
        stage: 'S1',
        code: 'WA_GAVE_UP',
        packVersion: null,
      });
      await deps.ports.waFinishInbound(item.metaMessageId, 'failed');
      continue;
    }
    await processInbound(deps, item);
  }
  return stale.length;
}
