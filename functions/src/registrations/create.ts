import {
  createRegistrationInput,
  FUNCTION_NAMES,
  isRegistrantRole,
  type CreateRegistrationResponse,
  type RegistrationStatus,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, permissionDenied } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { ingestRegistration } from './ingest';

/** Active registrations already using this e-mail (any channel). */
async function findByEmail(emailLower: string) {
  return db().query<{ reference_code: string; owner_uid: string | null }>(
    `select r.reference_code, r.owner_uid from public.registration_contacts c
     join public.registrations r on r.id = c.registration_id
     where c.email_lower = $1 and r.status <> 'cancelled' limit 10`,
    [emailLower],
  );
}

/**
 * Registration through the app's approved creation path (§7.4). A visitor gets
 * exactly one registration (source key `mobile:<uid>`); a retry or second tap
 * returns the same record. If a website registration already uses the
 * visitor's e-mail, they are asked to link it instead of creating a duplicate.
 */
export const createRegistration = callable(
  FUNCTION_NAMES.createRegistration,
  createRegistrationInput,
  async ({ actor, profile, data }) => {
    const isAdmin = actor.role === 'super_admin';
    if (!isAdmin && !isRegistrantRole(actor.role))
      throw permissionDenied('Only visitors, startups and exhibitors register for the event in the app.');

    const accountEmail = profile?.email ? profile.email.toLowerCase() : null;
    const email = isAdmin ? (data.email ?? null) : accountEmail;

    if (!isAdmin) {
      const mine = await one<{ id: string; reference_code: string; status: RegistrationStatus }>(
        db(),
        `select id, reference_code, status from public.registrations where owner_uid = $1::uuid limit 1`,
        [actor.uid],
      );
      if (mine) {
        return {
          registrationId: mine.id,
          referenceCode: mine.reference_code,
          status: mine.status,
          existing: true,
        } satisfies CreateRegistrationResponse;
      }
    }
    if (email) {
      const clash = (await findByEmail(email.toLowerCase())).find((r) => !r.owner_uid || r.owner_uid !== actor.uid);
      if (clash) {
        throw failedPrecondition(
          isAdmin
            ? `A registration with this e-mail already exists (${clash.reference_code}).`
            : 'A registration already uses your e-mail (for example from the website). Link it with its reference code instead.',
          'existing_registration',
        );
      }
    }

    const status: RegistrationStatus = isAdmin || data.submit ? 'submitted' : 'draft';
    const result = await runOnce(actor.uid, FUNCTION_NAMES.createRegistration, data.operationId, (tx) =>
      ingestRegistration(
        tx,
        {
          sourceSystem: 'mobile',
          sourceRecordId: isAdmin ? `manual-${data.operationId}` : actor.uid,
          fullName: data.fullName,
          organisation: data.organisation ?? null,
          category: data.category,
          sourceCategory: null,
          status,
          statusSource: 'app',
          sourceUpdatedAt: null,
          ownerUid: isAdmin ? null : actor.uid,
          contact: {
            email,
            phone: data.phone ?? null,
            arrival: data.arrival
              ? {
                  mode: data.arrival.mode,
                  expectedAt: data.arrival.expectedAt ? new Date(data.arrival.expectedAt) : null,
                  pickupRequired: data.arrival.pickupRequired,
                  pickupPoint: data.arrival.pickupPoint ?? null,
                  notes: data.arrival.notes ?? null,
                }
              : undefined,
            accessibilityNeeds: data.accessibilityNeeds ?? null,
          },
        },
        actor,
      ),
    );
    return {
      registrationId: result.registrationId,
      referenceCode: result.referenceCode,
      status: result.status,
      existing: result.outcome !== 'created',
    } satisfies CreateRegistrationResponse;
  },
);
