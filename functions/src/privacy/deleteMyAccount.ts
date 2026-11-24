import { deleteMyAccountInput, FUNCTION_NAMES } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, notFound } from '../core/errors';
import { readProfile } from '../core/profiles';
import { storageAdmin } from '../core/storageAdmin';

/**
 * Self-service account deletion (Google Play User Data & Account Deletion Policy).
 * Authenticated caller permanently removes their own account credentials and personal profile.
 * Anonymizes audit records and deactivates active passes.
 */
export const deleteMyAccount = callable(
  FUNCTION_NAMES.deleteMyAccount,
  deleteMyAccountInput,
  async ({ actor, data }) => {
    const uid = actor.uid;

    // 1. If caller is a Super Admin, verify they are not the sole active Super Admin.
    if (actor.role === 'super_admin') {
      const otherAdmins = await one<{ count: number }>(
        db(),
        `select count(*)::int as count from public.profiles where role = 'super_admin' and account_status = 'active' and id != $1::uuid`,
        [uid],
      );
      if (!otherAdmins || otherAdmins.count < 1) {
        throw failedPrecondition(
          'The sole Super Admin account cannot be deleted. Assign another Super Admin first.',
          'last_admin',
        );
      }
    }

    // 2. Delete the caller's evidence photos (taskEvidence/<task>/<uid>/<file>) through the Storage
    //    API, which removes the files too. SQL deletes on storage.objects are refused on Supabase.
    const evidence = await db().query<{ name: string }>(
      `select name from storage.objects where bucket_id = 'evidence' and (storage.foldername(name))[3] = $1::text`,
      [uid],
    );
    await storageAdmin().remove(
      'evidence',
      evidence.map((o) => o.name),
    );

    // 3. Perform database cleanup in a single atomic transaction.
    await db().transaction(async (tx) => {
      const profile = await readProfile(tx, uid, true);
      if (!profile) throw notFound('User profile not found.');

      // a) Record audit entry before profile is wiped (preserves audit trail of deletion)
      await auditInTransaction(tx, {
        actor,
        action: 'user.account_deleted',
        entityType: 'user',
        entityId: uid,
        details: { reason: data.reason ?? 'self_service_deletion' },
      });

      // b) Handle volunteer assignments
      await tx.query(`delete from public.assignments where volunteer_user_id = $1::uuid`, [uid]);
      await tx.query(
        `update public.assignments set visitor_uid = null, visitor_name = 'Deleted Attendee', visitor_contact_phone = null where visitor_uid = $1::uuid`,
        [uid],
      );

      // c) Clean up task assignments and coordinator scoping
      await tx.query(
        `update public.tasks set assignee_ids = array_remove(assignee_ids, $1::uuid) where $1::uuid = any(assignee_ids)`,
        [uid],
      );
      await tx.query(`update public.tasks set responsible_faculty_id = null where responsible_faculty_id = $1::uuid`, [
        uid,
      ]);
      await tx.query(`delete from public.task_assignments where volunteer_user_id = $1::uuid`, [uid]);

      // d) Staff directory, shifts, team memberships, and coordinator scoping
      await tx.query(`delete from public.staff_directory where user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.team_memberships where user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.coordinator_assignments where faculty_user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.attendance where user_id = $1::uuid`, [uid]);

      // e) Anonymize attendance assistance and checkins
      await tx.query(
        `update public.assistance_requests set requester_name = 'Deleted User' where requester_uid = $1::uuid`,
        [uid],
      );
      await tx.query(`update public.checkins set owner_uid = null where owner_uid = $1::uuid`, [uid]);

      // f) If the user had a registered pass, deactivate pass and anonymize contact info
      await tx.query(
        `update public.registration_contacts set phone = null, arrival = '{}'::jsonb, accommodation_notes = null
         where registration_id in (select id from public.registrations where owner_uid = $1::uuid)`,
        [uid],
      );
      await tx.query(
        `update public.registration_passes set active = false
         where registration_id in (select id from public.registrations where owner_uid = $1::uuid)`,
        [uid],
      );
      await tx.query(
        `update public.registrations set owner_uid = null, status = 'cancelled', status_reason = 'Account deleted by user'
         where owner_uid = $1::uuid`,
        [uid],
      );

      // g) Jury scores and rounds
      await tx.query(`delete from public.jury_scores where juror_id = $1::uuid`, [uid]);
      await tx.query(
        `update public.jury_rounds set juror_ids = array_remove(juror_ids, $1::uuid) where $1::uuid = any(juror_ids)`,
        [uid],
      );

      // h) In-app notifications, devices, consents, data requests
      await tx.query(`delete from public.inbox where user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.devices where user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.consents where user_id = $1::uuid`, [uid]);
      await tx.query(`delete from public.data_requests where user_id = $1::uuid`, [uid]);

      // i) Delete profile row
      await tx.query(`delete from public.profiles where id = $1::uuid`, [uid]);
    });

    // 4. Remove authentication credentials from Supabase Auth and revoke tokens
    await authAdmin().deleteUser(uid);

    return { ok: true as const, uid, deletedAt: new Date().toISOString() };
  },
);
