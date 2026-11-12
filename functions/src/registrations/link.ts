import { FUNCTION_NAMES, isRegistrantRole, linkRegistrationInput, type LinkRegistrationResponse } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import type { RegistrationRow } from './rows';

const NOT_MATCHED = 'No registration matches this reference and your verified e-mail.';
const NO_EMAIL_MATCH = 'No registration uses your e-mail address yet.';

type LinkRow = RegistrationRow & { email_lower: string | null };

/**
 * Link a website/imported registration to the visitor's app account (§7.1).
 * Always requires a verified account e-mail equal to the registration's e-mail — never
 * name matching (§7.3). With a reference code, that registration; without one (the app
 * asks on its own when a registrant has none), the one unclaimed registration made with
 * that e-mail, such as a Google Form response imported by staff.
 */
export const linkRegistration = callable(
  FUNCTION_NAMES.linkRegistration,
  linkRegistrationInput,
  async ({ actor, data }) => {
    if (!isRegistrantRole(actor.role)) throw permissionDenied('Only visitor and startup accounts link registrations.');
    const account = await authAdmin().getUserById(actor.uid);
    if (!account?.emailConfirmed || !account.email) {
      throw failedPrecondition(
        'Verify your e-mail address first (check your inbox), then try again.',
        'email_unverified',
      );
    }
    const email = account.email.toLowerCase();

    return db().transaction(async (tx) => {
      let reg: LinkRow | null | undefined;
      if (data.referenceCode) {
        reg = await one<LinkRow>(
          tx,
          `select r.*, c.email_lower from public.registrations r
         left join public.registration_contacts c on c.registration_id = r.id
         where r.reference_code = $1 for update of r`,
          [data.referenceCode],
        );
        if (!reg || reg.email_lower !== email) throw notFound(NOT_MATCHED);
      } else {
        const mine = await one<LinkRow>(
          tx,
          `select r.*, null::text as email_lower from public.registrations r where r.owner_uid = $1::uuid limit 1`,
          [actor.uid],
        );
        if (mine) return { registrationId: mine.id, referenceCode: mine.reference_code };
        const matches = await tx.query<LinkRow>(
          `select r.*, c.email_lower from public.registrations r
         join public.registration_contacts c on c.registration_id = r.id
         where c.email_lower = $1 and r.owner_uid is null and r.status <> 'cancelled'
         for update of r`,
          [email],
        );
        if (matches.length === 0) throw notFound(NO_EMAIL_MATCH);
        if (matches.length > 1) {
          throw failedPrecondition(
            'More than one registration uses your e-mail. Ask the helpdesk to merge them.',
            'duplicate_email',
          );
        }
        reg = matches[0]!;
      }
      const response = { registrationId: reg.id, referenceCode: reg.reference_code } satisfies LinkRegistrationResponse;
      if (reg.owner_uid === actor.uid) return response;
      if (reg.owner_uid) throw notFound(NOT_MATCHED);
      const own = await tx.query(`select 1 from public.registrations where owner_uid = $1::uuid limit 1`, [actor.uid]);
      if (own.length > 0) {
        throw failedPrecondition('Your account already has a registration. Contact the helpdesk to merge records.');
      }

      await tx.query(
        `update public.registrations set owner_uid = $2::uuid, version = version + 1, updated_at = now() where id = $1::uuid`,
        [reg.id, actor.uid],
      );
      if (reg.active_assignment_id) {
        await tx.query(`update public.assignments set visitor_uid = $2::uuid where id = $1::uuid`, [
          reg.active_assignment_id,
          actor.uid,
        ]);
      }
      await tx.query(`update public.checkins set owner_uid = $2::uuid where registration_id = $1::uuid`, [
        reg.id,
        actor.uid,
      ]);
      await auditInTransaction(tx, {
        actor,
        action: 'registration.linked',
        entityType: 'registration',
        entityId: reg.id,
        details: { by: data.referenceCode ? 'reference_code' : 'email' },
      });
      return response;
    });
  },
);
