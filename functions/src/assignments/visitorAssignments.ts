import {
  assignVolunteerInput,
  canAssignVisitors,
  endAssignmentInput,
  FUNCTION_NAMES,
  reassignVolunteerInput,
  type Actor,
  type AssignmentResponse,
  type Role,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one, type Sql } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { enqueueNotification } from '../core/notify';

/** Roles that can accompany a visitor. */
const HOST_ROLES: readonly Role[] = ['volunteer', 'lead'];

function requireAssigner(actor: Actor) {
  if (!canAssignVisitors(actor)) {
    throw permissionDenied('Only Super Admin or registration desk staff can assign volunteers to visitors.');
  }
}

interface AssignmentReads {
  reg: { id: string; owner_uid: string | null; full_name: string; status: string; phone: string | null };
  volunteer: {
    id: string;
    display_name: string;
    role: Role;
    account_status: string;
    phone: string | null;
    pref_share_contact: boolean;
    member_team_ids: string[];
    lead_team_ids: string[];
  } | null;
  active: { id: string; volunteer_user_id: string } | null;
}

async function readForAssignment(tx: Sql, registrationId: string, volunteerUserId: string): Promise<AssignmentReads> {
  if (!isUuid(registrationId)) throw notFound('Registration not found.');
  const reg = await one<AssignmentReads['reg'] & { active_assignment_id: string | null }>(
    tx,
    `select r.id, r.owner_uid, r.full_name, r.status, r.active_assignment_id, c.phone
     from public.registrations r left join public.registration_contacts c on c.registration_id = r.id
     where r.id = $1::uuid for update of r`,
    [registrationId],
  );
  if (!reg) throw notFound('Registration not found.');
  const volunteer = isUuid(volunteerUserId)
    ? await one<NonNullable<AssignmentReads['volunteer']>>(
        tx,
        `select id, display_name, role, account_status, phone, pref_share_contact, member_team_ids, lead_team_ids
         from public.profiles where id = $1::uuid`,
        [volunteerUserId],
      )
    : null;
  const active = reg.active_assignment_id
    ? await one<{ id: string; volunteer_user_id: string }>(
        tx,
        `select id, volunteer_user_id from public.assignments where id = $1::uuid and status = 'active' for update`,
        [reg.active_assignment_id],
      )
    : null;
  return { reg, volunteer, active };
}

/** Visitor eligibility and volunteer status checks (§6.3 step 3). */
function validate(reads: AssignmentReads): NonNullable<AssignmentReads['volunteer']> {
  if (reads.reg.status !== 'approved') {
    throw failedPrecondition('Only approved registrations can be assigned a volunteer.');
  }
  const v = reads.volunteer;
  if (!v || !HOST_ROLES.includes(v.role)) throw failedPrecondition('Choose an active volunteer or team lead.');
  if (v.account_status !== 'active') throw failedPrecondition('This volunteer account is suspended.');
  return v;
}

async function writeAssignment(
  tx: Sql,
  reads: AssignmentReads,
  volunteer: NonNullable<AssignmentReads['volunteer']>,
  actor: Actor,
  reason: string | null,
): Promise<string> {
  const teamIds = [...new Set([...volunteer.member_team_ids, ...volunteer.lead_team_ids])];
  const created = await one<{ id: string }>(
    tx,
    `insert into public.assignments (registration_id, visitor_uid, visitor_name, visitor_contact_phone,
       volunteer_user_id, volunteer_name, volunteer_contact_phone, volunteer_team_ids, status, assigned_by, reason)
     values ($1::uuid, $2::uuid, $3, $4, $5::uuid, $6, $7, $8::text[], 'active', $9, $10) returning id`,
    [
      reads.reg.id,
      reads.reg.owner_uid,
      reads.reg.full_name,
      reads.reg.phone,
      volunteer.id,
      volunteer.display_name,
      volunteer.pref_share_contact ? volunteer.phone : null,
      teamIds,
      actor.uid,
      reason,
    ],
  );
  await tx.query(
    `update public.registrations set active_assignment_id = $2::uuid, active_volunteer_id = $3::uuid,
       scope_team_ids = $4::text[], version = version + 1, updated_at = now() where id = $1::uuid`,
    [reads.reg.id, created!.id, volunteer.id, teamIds],
  );
  await tx.query(`update public.checkins set scope_team_ids = $2::text[] where registration_id = $1::uuid`, [
    reads.reg.id,
    teamIds,
  ]);
  return created!.id;
}

async function endActive(tx: Sql, assignmentId: string, actor: Actor, reason: string) {
  await tx.query(
    `update public.assignments set status = 'ended', ended_at = now(), ended_by = $2, end_reason = $3 where id = $1::uuid`,
    [assignmentId, actor.uid, reason],
  );
}

/** Assign a volunteer to a visitor that has none (§6.3). */
export const assignVolunteer = callable(
  FUNCTION_NAMES.assignVolunteer,
  assignVolunteerInput,
  async ({ actor, data }) => {
    requireAssigner(actor);
    return db().transaction(async (tx) => {
      const reads = await readForAssignment(tx, data.registrationId, data.volunteerUserId);
      const volunteer = validate(reads);
      if (reads.active) {
        throw failedPrecondition(
          'This visitor already has a volunteer. Use reassign to change it.',
          'already_assigned',
        );
      }
      const assignmentId = await writeAssignment(tx, reads, volunteer, actor, data.reason ?? null);
      await auditInTransaction(tx, {
        actor,
        action: 'assignment.created',
        entityType: 'registration',
        entityId: reads.reg.id,
        details: { assignmentId, volunteerUserId: data.volunteerUserId },
      });
      await enqueueNotification(tx, {
        recipientUids: [reads.reg.owner_uid, data.volunteerUserId],
        type: 'assignment_changed',
        entityType: 'registration',
        entityId: reads.reg.id,
      });
      return { assignmentId, previousAssignmentId: null } satisfies AssignmentResponse;
    });
  },
);

/**
 * Replace the visitor's volunteer. The previous assignment is ended, not
 * deleted, and both changes commit together — if anything fails, the previous
 * valid assignment remains intact (§6.3, §17.1 "reassignment preserves history").
 */
export const reassignVolunteer = callable(
  FUNCTION_NAMES.reassignVolunteer,
  reassignVolunteerInput,
  async ({ actor, data }) => {
    requireAssigner(actor);
    return db().transaction(async (tx) => {
      const reads = await readForAssignment(tx, data.registrationId, data.volunteerUserId);
      const volunteer = validate(reads);
      const active = reads.active;
      if (data.expectedAssignmentId && active?.id !== data.expectedAssignmentId) {
        throw failedPrecondition(
          'The assignment changed since you opened it. Refresh and try again.',
          'assignment_conflict',
        );
      }
      if (active?.volunteer_user_id === data.volunteerUserId) {
        throw failedPrecondition('This volunteer is already assigned to the visitor.');
      }
      if (active) await endActive(tx, active.id, actor, data.reason);
      const assignmentId = await writeAssignment(tx, reads, volunteer, actor, data.reason);
      await auditInTransaction(tx, {
        actor,
        action: 'assignment.reassigned',
        entityType: 'registration',
        entityId: reads.reg.id,
        details: {
          assignmentId,
          previousAssignmentId: active?.id ?? null,
          fromVolunteer: active?.volunteer_user_id ?? null,
          toVolunteer: data.volunteerUserId,
          reason: data.reason,
        },
      });
      await enqueueNotification(tx, {
        recipientUids: [reads.reg.owner_uid, data.volunteerUserId, active?.volunteer_user_id],
        type: 'assignment_changed',
        entityType: 'registration',
        entityId: reads.reg.id,
      });
      return { assignmentId, previousAssignmentId: active?.id ?? null } satisfies AssignmentResponse;
    });
  },
);

/** End a visitor's assignment without a replacement (kept as history). */
export const endAssignment = callable(FUNCTION_NAMES.endAssignment, endAssignmentInput, async ({ actor, data }) => {
  requireAssigner(actor);
  if (!isUuid(data.assignmentId)) throw notFound('Assignment not found.');
  return db().transaction(async (tx) => {
    const assignment = await one<{
      id: string;
      status: string;
      registration_id: string;
      visitor_uid: string | null;
      volunteer_user_id: string;
    }>(tx, `select * from public.assignments where id = $1::uuid for update`, [data.assignmentId]);
    if (!assignment) throw notFound('Assignment not found.');
    if (assignment.status !== 'active') throw failedPrecondition('This assignment has already ended.');
    await endActive(tx, assignment.id, actor, data.reason);
    const cleared = await tx.query(
      `update public.registrations set active_assignment_id = null, active_volunteer_id = null, scope_team_ids = '{}',
         version = version + 1, updated_at = now()
       where id = $1::uuid and active_assignment_id = $2::uuid returning id`,
      [assignment.registration_id, assignment.id],
    );
    if (cleared.length > 0) {
      await tx.query(`update public.checkins set scope_team_ids = '{}' where registration_id = $1::uuid`, [
        assignment.registration_id,
      ]);
    }
    await auditInTransaction(tx, {
      actor,
      action: 'assignment.ended',
      entityType: 'registration',
      entityId: assignment.registration_id,
      details: { assignmentId: assignment.id, reason: data.reason },
    });
    await enqueueNotification(tx, {
      recipientUids: [assignment.visitor_uid, assignment.volunteer_user_id],
      type: 'assignment_changed',
      entityType: 'registration',
      entityId: assignment.registration_id,
    });
    return { ok: true as const };
  });
});
