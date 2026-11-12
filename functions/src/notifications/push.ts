import { db, type Sql } from '../core/db';
import { logError } from '../core/log';

/** One Expo push message (https://docs.expo.dev/push-notifications/sending-notifications/). */
export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  sound: 'default';
  priority: 'high';
}

export type PushTicket = { status: 'ok' } | { status: 'error'; message?: string; details?: { error?: string } };

export interface PushSender {
  /** Send up to 100 messages; returns one ticket per message, in order. */
  send(messages: PushMessage[]): Promise<PushTicket[]>;
}

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Expo's free push service; `accessToken` is only needed when push security is enabled on the Expo account. */
export function expoPushSender(accessToken?: string): PushSender {
  return {
    async send(messages) {
      const res = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify(messages),
      });
      if (!res.ok) throw new Error(`Expo push failed: HTTP ${res.status}`);
      const json = (await res.json()) as { data?: PushTicket[] };
      return json.data ?? [];
    },
  };
}

interface OutboxRow {
  id: string;
  recipient_uids: string[];
  type: string;
  title: string;
  body: string;
  entity_type: string | null;
  entity_id: string | null;
}

const CHUNK = 100;

/**
 * Push one outbox item to its recipients' devices with generic copy and IDs
 * only — never names, reasons or contact data (§11.4). The inbox entries were
 * already written by the outbox trigger in the originating transaction, so the
 * app shows the notification even if a push is delayed or fails.
 */
async function deliverOne(tx: Sql, item: OutboxRow, sender: PushSender) {
  const devices = await tx.query<{ user_id: string; device_id: string; token: string }>(
    `select d.user_id, d.device_id, d.token from public.devices d
     join public.profiles p on p.id = d.user_id
     where d.user_id = any($1::uuid[]) and p.pref_notifications and p.account_status = 'active'`,
    [item.recipient_uids],
  );
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < devices.length; i += CHUNK) {
    const chunk = devices.slice(i, i + CHUNK);
    const tickets = await sender.send(
      chunk.map((d) => ({
        to: d.token,
        title: item.title,
        body: item.body,
        data: {
          type: item.type,
          entityType: item.entity_type ?? '',
          entityId: item.entity_id ?? '',
          outboxId: item.id,
        },
        sound: 'default',
        priority: 'high',
      })),
    );
    for (const [j, ticket] of tickets.entries()) {
      if (ticket.status === 'ok') {
        sent++;
        continue;
      }
      failed++;
      // Device tokens are not business records: drop the ones Expo reports as gone.
      const device = chunk[j];
      if (device && ticket.details?.error === 'DeviceNotRegistered') {
        await tx.query(`delete from public.devices where user_id = $1::uuid and device_id = $2`, [
          device.user_id,
          device.device_id,
        ]);
      }
    }
  }
  return { sent, failed };
}

/**
 * Deliver pending outbox items (oldest first). Concurrent runs skip rows
 * another run holds, so a webhook burst never pushes an item twice.
 */
export async function deliverPending(sender: PushSender, limit = 50): Promise<{ processed: number }> {
  return db().transaction(async (tx) => {
    const items = await tx.query<OutboxRow>(
      `select id, recipient_uids, type, title, body, entity_type, entity_id from public.notification_outbox
       where status = 'pending' order by created_at limit $1 for update skip locked`,
      [limit],
    );
    for (const item of items) {
      try {
        const { sent, failed } = await deliverOne(tx, item, sender);
        await tx.query(
          `update public.notification_outbox set status = 'sent', sent = $2, failed = $3, sent_at = now() where id = $1::uuid`,
          [item.id, sent, failed],
        );
      } catch (error) {
        logError('notification delivery failed', { id: item.id, error });
        await tx.query(`update public.notification_outbox set status = 'failed', sent_at = now() where id = $1::uuid`, [
          item.id,
        ]);
      }
    }
    return { processed: items.length };
  });
}
