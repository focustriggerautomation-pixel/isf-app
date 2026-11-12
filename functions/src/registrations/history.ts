import type { RegistrationStatus, Role } from '@isf/shared';
import type { Sql } from '../core/db';

export async function recordStatusHistory(
  tx: Sql,
  registrationId: string,
  entry: {
    from: RegistrationStatus | null;
    to: RegistrationStatus;
    actorUid: string;
    actorRole: Role | 'system';
    reason: string | null;
  },
): Promise<void> {
  await tx.query(
    `insert into public.registration_history (registration_id, from_status, to_status, actor_uid, actor_role, reason)
     values ($1::uuid, $2, $3, $4, $5, $6)`,
    [registrationId, entry.from, entry.to, entry.actorUid, entry.actorRole, entry.reason],
  );
}
