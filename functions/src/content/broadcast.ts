import type { NotificationType, Role } from '@isf/shared';
import { db, one } from '../core/db';
import { logError } from '../core/log';
import { NOTIFICATION_COPY } from '../core/notify';

/** Recipients per outbox item (one Expo push request carries at most 100 messages). */
const CHUNK = 100;

/**
 * Queue a notification for every active account with one of `roles`
 * (announcements, schedule changes). Runs after the publishing transaction
 * has committed: the content is authoritative and readable in the app even if
 * a push is delayed or fails (§11.4).
 */
export async function broadcastToRoles(
  roles: readonly Role[],
  type: NotificationType,
  entityType: string,
  entityId: string,
): Promise<number> {
  try {
    const row = await one<{ n: number }>(
      db(),
      `with recipients as (
         select id, (row_number() over (order by id) - 1) / ${CHUNK} as chunk
         from public.profiles where role = any($1::text[]) and account_status = 'active'
       ), queued as (
         insert into public.notification_outbox (recipient_uids, type, title, body, entity_type, entity_id)
         select array_agg(id), $2, $3, $4, $5, $6 from recipients group by chunk
         returning cardinality(recipient_uids) as n
       )
       select coalesce(sum(n), 0)::int as n from queued`,
      [roles, type, NOTIFICATION_COPY[type].title, NOTIFICATION_COPY[type].body, entityType, entityId],
    );
    return row?.n ?? 0;
  } catch (error) {
    logError('broadcast failed', { type, entityType, entityId, error });
    return 0;
  }
}
