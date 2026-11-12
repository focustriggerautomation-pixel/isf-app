import {
  checkInInput,
  evaluateCheckIn,
  FUNCTION_NAMES,
  type CheckInResponse,
  type CheckInStatus,
  type RegistrationStatus,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { fromRejection, notFound, permissionDenied } from '../core/errors';
import { hashToken } from '../registrations/codes';
import { deskView, readDeskViewRow } from './view';

const NOT_A_PASS = 'This QR code is not a valid ISF Jathara pass.';

/**
 * Record a visitor's arrival (§3.4 workflow, §8.2). The QR holds only an
 * opaque token that is looked up here (§8.3). A pass that is already checked
 * in returns the existing check-in — a duplicate or concurrent scan never
 * creates a second record (§17.3). Never queued offline.
 */
export const checkIn = callable(FUNCTION_NAMES.checkIn, checkInInput, async ({ actor, profile, data }) => {
  if (actor.role !== 'desk' && actor.role !== 'super_admin') {
    throw permissionDenied('Only registration desk staff can check visitors in.');
  }
  let registrationId = data.registrationId ?? null;
  if (data.token) {
    const pass = await one<{ registration_id: string; active: boolean }>(
      db(),
      `select registration_id, active from public.registration_passes where token_hash = $1`,
      [await hashToken(data.token)],
    );
    if (!pass?.active) throw notFound(NOT_A_PASS);
    registrationId = pass.registration_id;
  }
  if (!isUuid(registrationId)) throw notFound('Registration not found.');
  const method = data.token ? 'qr' : 'manual';

  return db().transaction(async (tx) => {
    // Locking the registration serialises concurrent scans of the same pass.
    const reg = await readDeskViewRow(tx, registrationId, true);
    if (!reg) throw notFound(data.token ? NOT_A_PASS : 'Registration not found.');
    const decision = evaluateCheckIn({
      registrationStatus: reg.status as RegistrationStatus,
      checkInStatus: reg.check_in_status as CheckInStatus,
      actorRole: actor.role,
    });
    if (!decision.ok) throw fromRejection(decision);

    if (decision.kind === 'duplicate') {
      await tx.query(
        `insert into public.checkin_events (registration_id, type, actor_uid, method) values ($1::uuid, 'duplicate_scan', $2, $3)`,
        [reg.id, actor.uid, method],
      );
      const existing = await one<{ checked_in_at: Date; by_name: string | null }>(
        tx,
        `select c.checked_in_at, sd.display_name as by_name from public.checkins c
         left join public.staff_directory sd on sd.user_id::text = c.checked_in_by
         where c.registration_id = $1::uuid`,
        [reg.id],
      );
      return {
        outcome: 'already_checked_in',
        checkedInAt: (existing ? new Date(existing.checked_in_at) : new Date()).toISOString(),
        checkedInByName: existing?.by_name ?? null,
        registration: deskView(reg),
      } satisfies CheckInResponse;
    }

    const now = (await one<{ now: Date }>(tx, `select now() as now`))!.now;
    await tx.query(
      `insert into public.checkins (registration_id, owner_uid, status, method, checked_in_at, checked_in_by, scope_team_ids)
       values ($1::uuid, $2::uuid, 'checked_in', $3, $4::timestamptz, $5, $6::text[])
       on conflict (registration_id) do update set
         owner_uid = excluded.owner_uid, status = 'checked_in', method = excluded.method,
         checked_in_at = excluded.checked_in_at, checked_in_by = excluded.checked_in_by,
         reversed_at = null, reversed_by = null, reversal_reason = null,
         check_in_count = checkins.check_in_count + 1, scope_team_ids = excluded.scope_team_ids, updated_at = now()`,
      [reg.id, reg.owner_uid, method, now, actor.uid, reg.scope_team_ids],
    );
    await tx.query(
      `insert into public.checkin_events (registration_id, type, actor_uid, method) values ($1::uuid, 'check_in', $2, $3)`,
      [reg.id, actor.uid, method],
    );
    await tx.query(
      `update public.registrations set check_in_status = 'checked_in', checked_in_at = $2::timestamptz,
         version = version + 1, updated_at = now() where id = $1::uuid`,
      [reg.id, now],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'checkin.created',
      entityType: 'registration',
      entityId: reg.id,
      details: { method },
    });
    const at = new Date(now).toISOString();
    return {
      outcome: 'checked_in',
      checkedInAt: at,
      checkedInByName: profile?.displayName ?? null,
      registration: { ...deskView(reg), checkInStatus: 'checked_in', checkedInAt: at },
    } satisfies CheckInResponse;
  });
});
