import {
  checkRegistrationTransition,
  type CheckInStatus,
  type RegistrationCategory,
  type RegistrationStatus,
  type Role,
  type SourceSystem,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { one, type Sql } from '../core/db';
import { enqueueNotification } from '../core/notify';
import { newReferenceCode } from './codes';
import { recordStatusHistory } from './history';
import { hasPass, issuePass } from './pass';
import { EMPTY_ARRIVAL, type ArrivalJson, type ContactRow, type RegistrationRow } from './rows';

/**
 * Canonical registration upsert shared by mobile sign-up, CSV import and the
 * website API (§7). One registration per (source_system, source_record_id),
 * enforced by a unique constraint.
 */
interface IngestInput {
  sourceSystem: SourceSystem;
  sourceRecordId: string;
  fullName: string;
  organisation: string | null;
  category: RegistrationCategory;
  sourceCategory: string | null;
  status: RegistrationStatus;
  /** `app` for registrations made in this app; `source` for external systems. */
  statusSource: 'source' | 'app';
  sourceUpdatedAt: Date | null;
  ownerUid: string | null;
  contact: {
    email: string | null;
    phone: string | null;
    arrival?: {
      mode: string | null;
      expectedAt: Date | null;
      pickupRequired: boolean;
      pickupPoint: string | null;
      notes: string | null;
    };
    accessibilityNeeds?: string | null;
  };
}

type IngestOutcome = {
  outcome: 'created' | 'updated' | 'unchanged' | 'stale';
  registrationId: string;
  referenceCode: string;
  status: RegistrationStatus;
  conflict: boolean;
};

type Actor = { uid: string; role: Role | 'system' | 'integration' };

const arrivalJson = (a: IngestInput['contact']['arrival']): ArrivalJson =>
  a ? { ...a, expectedAt: a.expectedAt ? a.expectedAt.toISOString() : null } : EMPTY_ARRIVAL;

/** Compare arrivals by meaning, not by JSON key order or timestamp format. */
const sameArrival = (a: Partial<ArrivalJson> | null | undefined, b: ArrivalJson) => {
  const t = (v: string | null | undefined) => (v ? new Date(v).getTime() : null);
  return (
    (a?.mode ?? null) === b.mode &&
    t(a?.expectedAt) === t(b.expectedAt) &&
    (a?.pickupRequired ?? false) === b.pickupRequired &&
    (a?.pickupPoint ?? null) === b.pickupPoint &&
    (a?.notes ?? null) === b.notes
  );
};

/** Unique reference code (retries on the rare collision). */
async function freshReferenceCode(tx: Sql): Promise<string> {
  for (;;) {
    const code = newReferenceCode();
    const taken = await tx.query(`select 1 from public.registrations where reference_code = $1`, [code]);
    if (taken.length === 0) return code;
  }
}

export async function ingestRegistration(tx: Sql, input: IngestInput, actor: Actor): Promise<IngestOutcome> {
  const actorRole: Role | 'system' = actor.role === 'integration' ? 'system' : actor.role;
  const reg = await one<RegistrationRow>(
    tx,
    `select * from public.registrations where source_system = $1 and source_record_id = $2 for update`,
    [input.sourceSystem, input.sourceRecordId],
  );

  // ---- create
  if (!reg) {
    const referenceCode = await freshReferenceCode(tx);
    const created = await one<{ id: string }>(
      tx,
      `insert into public.registrations (
         reference_code, source_system, source_record_id, source_updated_at, source_category, owner_uid,
         full_name, full_name_lower, organisation, category, status, status_source, status_updated_at,
         status_updated_by, created_by)
       values ($1, $2, $3, $4::timestamptz, $5, $6::uuid, $7, lower($7), $8, $9, $10, $11, now(), $12, $12)
       on conflict (source_system, source_record_id) do nothing
       returning id`,
      [
        referenceCode,
        input.sourceSystem,
        input.sourceRecordId,
        input.sourceUpdatedAt?.toISOString() ?? null,
        input.sourceCategory,
        input.ownerUid,
        input.fullName,
        input.organisation,
        input.category,
        input.status,
        input.statusSource,
        actor.uid,
      ],
    );
    // A concurrent ingest of the same source record won the race: treat as an update.
    if (!created) return ingestRegistration(tx, input, actor);
    const id = created.id;
    await tx.query(
      `insert into public.registration_contacts (registration_id, email, email_lower, phone, arrival, accessibility_needs)
       values ($1::uuid, $2, lower($2), $3, $4::jsonb, $5)`,
      [
        id,
        input.contact.email,
        input.contact.phone,
        JSON.stringify(arrivalJson(input.contact.arrival)),
        input.contact.accessibilityNeeds ?? null,
      ],
    );
    await recordStatusHistory(tx, id, { from: null, to: input.status, actorUid: actor.uid, actorRole, reason: null });
    if (input.status === 'approved') await issuePass(tx, id);
    await auditInTransaction(tx, {
      actor,
      action: 'registration.created',
      entityType: 'registration',
      entityId: id,
      details: { sourceSystem: input.sourceSystem, status: input.status },
    });
    return { outcome: 'created', registrationId: id, referenceCode, status: input.status, conflict: false };
  }

  // ---- update an existing canonical record
  const stored = reg.source_updated_at;
  const base = { registrationId: reg.id, referenceCode: reg.reference_code, status: reg.status as RegistrationStatus };
  if (input.sourceUpdatedAt && stored && input.sourceUpdatedAt.getTime() < stored.getTime()) {
    return { ...base, outcome: 'stale', conflict: false }; // out-of-order delivery (§7.3)
  }

  const sets: string[] = [];
  const values: unknown[] = [reg.id];
  const set = (column: string, value: unknown, cast = '') => {
    values.push(value);
    sets.push(`${column} = $${values.length}${cast}`);
  };
  if (input.fullName !== reg.full_name) {
    set('full_name', input.fullName);
    set('full_name_lower', input.fullName.toLowerCase());
  }
  if (input.organisation !== reg.organisation) set('organisation', input.organisation);
  if (input.category !== reg.category) set('category', input.category);
  if (input.sourceCategory !== (reg.source_category ?? null)) set('source_category', input.sourceCategory);
  if (input.sourceUpdatedAt && (!stored || input.sourceUpdatedAt.getTime() !== stored.getTime())) {
    set('source_updated_at', input.sourceUpdatedAt.toISOString(), '::timestamptz');
  }

  // Source status is applied only while the app has not taken over the
  // decision; otherwise a difference is flagged for reconciliation (§16.4).
  let conflict = false;
  let newStatus = reg.status as RegistrationStatus;
  if (input.status !== reg.status) {
    const allowed =
      reg.status_source === 'source' &&
      checkRegistrationTransition({
        from: reg.status as RegistrationStatus,
        to: input.status,
        actor: 'system',
        checkInStatus: reg.check_in_status as CheckInStatus,
      }).ok;
    if (allowed) {
      newStatus = input.status;
      set('status', newStatus);
      sets.push('status_updated_at = now()');
      set('status_updated_by', actor.uid);
      sets.push('status_reason = null');
      await recordStatusHistory(tx, reg.id, {
        from: reg.status as RegistrationStatus,
        to: newStatus,
        actorUid: actor.uid,
        actorRole,
        reason: 'Source system update',
      });
      if (newStatus === 'approved' && !(await hasPass(tx, reg.id))) await issuePass(tx, reg.id);
      await enqueueNotification(tx, {
        recipientUids: [reg.owner_uid],
        type: 'registration_status',
        entityType: 'registration',
        entityId: reg.id,
      });
    } else {
      conflict = true;
    }
  }
  const desiredSync = conflict ? 'conflict' : 'synced';
  if (desiredSync !== reg.sync_status) set('sync_status', desiredSync);

  const c = await one<ContactRow>(tx, `select * from public.registration_contacts where registration_id = $1::uuid`, [
    reg.id,
  ]);
  const nextArrival = arrivalJson(input.contact.arrival);
  const contactChanged =
    input.contact.email !== (c?.email ?? null) ||
    input.contact.phone !== (c?.phone ?? null) ||
    (input.contact.arrival !== undefined && !sameArrival(c?.arrival, nextArrival)) ||
    (input.contact.accessibilityNeeds !== undefined &&
      (input.contact.accessibilityNeeds ?? null) !== (c?.accessibility_needs ?? null));
  if (contactChanged) {
    await tx.query(
      `insert into public.registration_contacts (registration_id, email, email_lower, phone, arrival, accessibility_needs)
       values ($1::uuid, $2, lower($2), $3, $4::jsonb, $5)
       on conflict (registration_id) do update set
         email = excluded.email, email_lower = excluded.email_lower, phone = excluded.phone,
         arrival = case when $6 then excluded.arrival else registration_contacts.arrival end,
         accessibility_needs = case when $7 then excluded.accessibility_needs else registration_contacts.accessibility_needs end,
         updated_at = now()`,
      [
        reg.id,
        input.contact.email,
        input.contact.phone,
        JSON.stringify(nextArrival),
        input.contact.accessibilityNeeds ?? null,
        input.contact.arrival !== undefined,
        input.contact.accessibilityNeeds !== undefined,
      ],
    );
  }

  if (sets.length === 0 && !contactChanged) {
    return { ...base, outcome: 'unchanged', conflict };
  }
  await tx.query(
    `update public.registrations set ${[...sets, 'version = version + 1', 'updated_at = now()'].join(', ')} where id = $1::uuid`,
    values,
  );
  await auditInTransaction(tx, {
    actor,
    action: 'registration.synced',
    entityType: 'registration',
    entityId: reg.id,
    details: { sourceSystem: input.sourceSystem, status: newStatus, conflict },
  });
  return { ...base, status: newStatus, outcome: 'updated', conflict };
}
