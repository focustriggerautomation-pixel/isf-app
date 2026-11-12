/**
 * Staff takeover of WhatsApp conversations (AI Help Desk HR-H-04, HDP-09 section 4.3), from
 * ISFApp's admin area. The Help Desk opens a takeover when a verified person asks for staff and
 * stores their messages encrypted; here staff list, claim, read, reply and close.
 *
 * - Access: `canHandleWhatsAppTakeovers` for the queue and claiming; reading and replying only by
 *   the staff member holding the conversation; Super Admin may also read and close.
 * - Every read of content and every change is audited, without content (HQ-29 rule 3).
 * - Content stays encrypted at rest (HELPDESK_WA_KEY); staff replies are queued encrypted for the
 *   Help Desk sender. Deletion after close is the database job `helpdesk.wa_takeover_purge`.
 */
import {
  FUNCTION_NAMES,
  WHATSAPP_REPLY_WINDOW_HOURS,
  canHandleWhatsAppTakeovers,
  closeWhatsAppTakeoverInput,
  isSuperAdmin,
  listWhatsAppTakeoversInput,
  replyWhatsAppTakeoverInput,
  takeoverIdInput,
  type Actor,
  type TakeoverDetail,
  type TakeoverSummary,
} from '@isf/shared';
import { auditInTransaction, auditNow } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Sql } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { decryptText, encryptText, whatsappKey } from '../core/whatsappCrypto';

/** Sent when staff close the conversation (fixed wording; no promise of response times, HR-H-05). */
export const TAKEOVER_CLOSED_TEXT =
  'A member of the help desk team has closed this conversation. You can keep asking the automatic help desk here.';

interface TakeoverRow {
  id: string;
  status: TakeoverSummary['status'];
  assigned_to: string | null;
  assigned_name: string | null;
  requested_at: Date | string;
  claimed_at: Date | string | null;
  last_user_at: Date | string;
  closed_at: Date | string | null;
  message_count: number;
  to_number: string | null;
  purged_at: Date | string | null;
}

const iso = (v: Date | string | null) => (v === null ? null : new Date(v).toISOString());

const SELECT = `select t.id, t.status, t.assigned_to, p.display_name as assigned_name, t.requested_at, t.claimed_at,
  t.last_user_at, t.closed_at, t.message_count, t.to_number, t.purged_at
  from helpdesk.wa_takeovers t left join public.profiles p on p.id = t.assigned_to`;

function summary(r: TakeoverRow): TakeoverSummary {
  const last = new Date(r.last_user_at);
  return {
    id: r.id,
    status: r.status,
    assignedTo: r.assigned_to,
    assignedName: r.assigned_name,
    requestedAt: iso(r.requested_at)!,
    claimedAt: iso(r.claimed_at),
    lastUserAt: last.toISOString(),
    closedAt: iso(r.closed_at),
    messageCount: Number(r.message_count),
    replyWindowOpen: r.status !== 'closed' && Date.now() - last.getTime() < WHATSAPP_REPLY_WINDOW_HOURS * 3_600_000,
  };
}

function requireStaff(actor: Actor) {
  if (!canHandleWhatsAppTakeovers(actor)) {
    throw permissionDenied('Only the Registration & Helpdesk team can handle WhatsApp conversations.');
  }
}

function requireKey(): CryptoKey {
  const key = whatsappKey();
  if (!key) throw failedPrecondition('WhatsApp is not configured on the server.', 'whatsapp-not-configured');
  return key;
}

async function load(sql: Sql, id: string, lock = false): Promise<TakeoverRow> {
  const r = await one<TakeoverRow>(sql, `${SELECT} where t.id = $1::uuid${lock ? ' for update of t' : ''}`, [id]);
  if (!r) throw notFound('This conversation could not be found.');
  return r;
}

const holds = (actor: Actor, t: TakeoverRow) => t.assigned_to === actor.uid;

async function denied(actor: Actor, action: string, id: string) {
  await auditNow({ actor, action, entityType: 'whatsapp_takeover', entityId: id, result: 'denied' });
}

/** The queue: no content and no phone numbers. */
export const listWhatsAppTakeovers = callable(
  FUNCTION_NAMES.listWhatsAppTakeovers,
  listWhatsAppTakeoversInput,
  async ({ actor, data }) => {
    requireStaff(actor);
    const rows = await db().query<TakeoverRow>(
      `${SELECT} where t.status in ('requested', 'active')${data.includeClosed ? ` or t.closed_at > now() - interval '1 day'` : ''}
       order by (t.status = 'requested') desc, t.last_user_at desc limit 200`,
    );
    return { takeovers: rows.map(summary) };
  },
);

/** Content, decrypted for the staff member holding the conversation (or Super Admin). Audited. */
export const getWhatsAppTakeover = callable(
  FUNCTION_NAMES.getWhatsAppTakeover,
  takeoverIdInput,
  async ({ actor, data }) => {
    requireStaff(actor);
    const key = requireKey();
    const t = await load(db(), data.id);
    if (!holds(actor, t) && !isSuperAdmin(actor)) {
      await denied(actor, 'whatsapp_takeover.view', data.id);
      throw permissionDenied('Take this conversation first to read it.');
    }
    const messages = await db().query<{
      id: string | number;
      direction: 'in' | 'out';
      body: string;
      staff_name: string | null;
      created_at: Date | string;
    }>(
      `select m.id, m.direction, m.body, p.display_name as staff_name, m.created_at
     from helpdesk.wa_takeover_messages m left join public.profiles p on p.id = m.staff_uid
     where m.takeover_id = $1::uuid order by m.id`,
      [data.id],
    );
    await auditNow({
      actor,
      action: 'whatsapp_takeover.view',
      entityType: 'whatsapp_takeover',
      entityId: data.id,
      details: { messages: messages.length },
    });
    const detail: TakeoverDetail = {
      ...summary(t),
      messages: await Promise.all(
        messages.map(async (m) => ({
          id: String(m.id),
          direction: m.direction,
          text: await decryptText(key, m.body).catch(() => '[message could not be read]'),
          staffName: m.staff_name,
          at: new Date(m.created_at).toISOString(),
        })),
      ),
    };
    return detail;
  },
);

/** Take a waiting conversation (the bot then stays silent). Super Admin may also take an active one. */
export const claimWhatsAppTakeover = callable(
  FUNCTION_NAMES.claimWhatsAppTakeover,
  takeoverIdInput,
  async ({ actor, data }) => {
    requireStaff(actor);
    return db().transaction(async (tx) => {
      const t = await load(tx, data.id, true);
      if (t.status === 'closed') throw failedPrecondition('This conversation is closed.', 'closed');
      if (t.status === 'active' && !holds(actor, t) && !isSuperAdmin(actor)) {
        throw failedPrecondition('Another staff member already has this conversation.', 'taken');
      }
      await tx.query(
        `update helpdesk.wa_takeovers set status = 'active', assigned_to = $2::uuid, claimed_at = coalesce(claimed_at, now())
         where id = $1::uuid`,
        [data.id, actor.uid],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'whatsapp_takeover.claim',
        entityType: 'whatsapp_takeover',
        entityId: data.id,
        details: { previousStatus: t.status, reassigned: t.status === 'active' && !holds(actor, t) },
      });
      return { id: data.id, status: 'active' as const };
    });
  },
);

/** Queue one message to the person: encrypted at rest, sent by the Help Desk sender. */
async function queueMessage(tx: Sql, key: CryptoKey, to: string, text: string) {
  const body = JSON.stringify({ type: 'text', text: { body: text, preview_url: false } });
  await tx.query(`insert into helpdesk.wa_outbound (to_number, body_ref) values ($1, $2)`, [
    to,
    await encryptText(key, body),
  ]);
}

export const replyWhatsAppTakeover = callable(
  FUNCTION_NAMES.replyWhatsAppTakeover,
  replyWhatsAppTakeoverInput,
  async ({ actor, data }) => {
    requireStaff(actor);
    const key = requireKey();
    const mayReply = (t: TakeoverRow) => holds(actor, t) && t.status === 'active';
    const refusal = () => permissionDenied('Only the staff member holding this conversation can reply.');
    // Checked (and a denial audited) before the transaction; re-checked under the row lock inside it.
    if (!mayReply(await load(db(), data.id))) {
      await denied(actor, 'whatsapp_takeover.reply', data.id);
      throw refusal();
    }
    return runOnce(actor.uid, FUNCTION_NAMES.replyWhatsAppTakeover, data.operationId, async (tx) => {
      const t = await load(tx, data.id, true);
      if (!mayReply(t)) throw refusal();
      if (!summary(t).replyWindowOpen) {
        throw failedPrecondition(
          'WhatsApp allows replies only within 24 hours of the person’s last message.',
          'reply-window-closed',
        );
      }
      if (!t.to_number) throw failedPrecondition('This conversation can no longer receive replies.', 'no-number');
      await tx.query(
        `insert into helpdesk.wa_takeover_messages (takeover_id, direction, body, staff_uid) values ($1::uuid, 'out', $2, $3::uuid)`,
        [data.id, await encryptText(key, data.text), actor.uid],
      );
      await tx.query(`update helpdesk.wa_takeovers set message_count = message_count + 1 where id = $1::uuid`, [
        data.id,
      ]);
      await queueMessage(tx, key, t.to_number, data.text);
      await auditInTransaction(tx, {
        actor,
        action: 'whatsapp_takeover.reply',
        entityType: 'whatsapp_takeover',
        entityId: data.id,
        details: { characters: data.text.length },
      });
      return { id: data.id, queued: true };
    });
  },
);

/**
 * Close: the bot answers again, the encrypted number is dropped at once, and the content is
 * deleted by the database job within 24 hours (HQ-29 rule 2).
 */
export const closeWhatsAppTakeover = callable(
  FUNCTION_NAMES.closeWhatsAppTakeover,
  closeWhatsAppTakeoverInput,
  async ({ actor, data }) => {
    requireStaff(actor);
    const mayClose = (t: TakeoverRow) => t.status === 'closed' || holds(actor, t) || isSuperAdmin(actor);
    const refusal = () => permissionDenied('Only the staff member holding this conversation can close it.');
    if (!mayClose(await load(db(), data.id))) {
      await denied(actor, 'whatsapp_takeover.close', data.id);
      throw refusal();
    }
    return runOnce(actor.uid, FUNCTION_NAMES.closeWhatsAppTakeover, data.operationId, async (tx) => {
      const t = await load(tx, data.id, true);
      if (t.status === 'closed') return { id: data.id, status: 'closed' as const, notified: false };
      if (!mayClose(t)) throw refusal();
      // Tell the person, if WhatsApp still allows a free-form message (24-hour window).
      const key = whatsappKey();
      const notified = !!key && !!t.to_number && t.status === 'active' && summary(t).replyWindowOpen;
      if (notified) await queueMessage(tx, key!, t.to_number!, TAKEOVER_CLOSED_TEXT);
      await tx.query(
        `update helpdesk.wa_takeovers set status = 'closed', closed_at = now(), closed_by = $2::uuid,
           close_reason = $3, to_number = null
         where id = $1::uuid`,
        [data.id, actor.uid, data.reason],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'whatsapp_takeover.close',
        entityType: 'whatsapp_takeover',
        entityId: data.id,
        details: { reason: data.reason, previousStatus: t.status, notified },
      });
      return { id: data.id, status: 'closed' as const, notified };
    });
  },
);
