import {
  createAssistanceRequestInput,
  evaluateAssistanceAction,
  FUNCTION_NAMES,
  HELPDESK_TEAM_ID,
  isStaff,
  MANAGEMENT_TEAM_ID,
  updateAssistanceRequestInput,
  type AssistanceMutationResponse,
  type AssistanceStatus,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, isUuid, one, type Sql } from '../core/db';
import { failedPrecondition, fromRejection, notFound } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { enqueueNotification, readSuperAdmins } from '../core/notify';

async function teamSupervisors(tx: Sql, teamId: string): Promise<{ leads: string[]; faculty: string[] }> {
  const team = await one<{ lead_user_ids: string[]; faculty_coordinator_ids: string[] }>(
    tx,
    `select lead_user_ids, faculty_coordinator_ids from public.teams where id = $1`,
    [teamId],
  );
  return { leads: team?.lead_user_ids ?? [], faculty: team?.faculty_coordinator_ids ?? [] };
}

/**
 * Every new request alerts staff (often by push), so one person may raise at
 * most `recent` requests per `recentWindow` and keep at most `open` unresolved.
 */
const REQUEST_LIMITS = { recent: 5, recentWindow: '10 minutes', open: 10 } as const;

async function assertWithinRequestLimits(tx: Sql, requesterUid: string): Promise<void> {
  // Serialise one person's simultaneous requests so the counts stay exact.
  await tx.query(`select 1 from public.profiles where id = $1::uuid for update`, [requesterUid]);
  const counts = await one<{ recent: number; open: number }>(
    tx,
    `select count(*) filter (where created_at > now() - $2::interval)::int as recent,
            count(*) filter (where status not in ('resolved', 'cancelled'))::int as open
       from public.assistance_requests where requester_uid = $1::uuid`,
    [requesterUid, REQUEST_LIMITS.recentWindow],
  );
  if ((counts?.recent ?? 0) >= REQUEST_LIMITS.recent) {
    throw failedPrecondition(
      'Too many requests in a short time. Wait a few minutes, or ask at the helpdesk in person.',
      'rate_limited',
    );
  }
  if ((counts?.open ?? 0) >= REQUEST_LIMITS.open) {
    throw failedPrecondition(
      `You already have ${REQUEST_LIMITS.open} open requests. Wait for those to be handled first.`,
      'too_many_open',
    );
  }
}

async function recordUpdate(
  tx: Sql,
  requestId: string,
  entry: {
    action: string;
    previousStatus: string | null;
    newStatus: string;
    actorUid: string;
    actorRole: string;
    note: string | null;
  },
) {
  await tx.query(
    `insert into public.assistance_updates (request_id, action, previous_status, new_status, actor_uid, actor_role, note)
     values ($1::uuid, $2, $3, $4, $5, $6, $7)`,
    [requestId, entry.action, entry.previousStatus, entry.newStatus, entry.actorUid, entry.actorRole, entry.note],
  );
}

/**
 * Raise a help request or incident (§3.1, §3.2). Routing happens here, never
 * on the client: a visitor's request goes to their assigned volunteer, or to
 * the Registration & Helpdesk team when they have none. Queueable offline.
 */
export const createAssistanceRequest = callable(
  FUNCTION_NAMES.createAssistanceRequest,
  createAssistanceRequestInput,
  async ({ actor, profile, data }) =>
    runOnce(actor.uid, FUNCTION_NAMES.createAssistanceRequest, data.operationId, async (tx) => {
      await assertWithinRequestLimits(tx, actor.uid);
      let registrationId: string | null = null;
      let assignedVolunteerId: string | null = null;
      let teamId: string = HELPDESK_TEAM_ID;
      let kind = data.kind;

      if (!isStaff(actor.role)) {
        // Visitors and the other non-staff roles (jury, startup, speaker) ask for help; only event staff raise
        // incidents or staffing requests, or route a request to a team.
        kind = 'assistance';
        const reg = await one<{ id: string; active_volunteer_id: string | null; scope_team_ids: string[] }>(
          tx,
          `select id, active_volunteer_id, scope_team_ids from public.registrations where owner_uid = $1::uuid limit 1`,
          [actor.uid],
        );
        registrationId = reg?.id ?? null;
        assignedVolunteerId = reg?.active_volunteer_id ?? null;
        teamId = assignedVolunteerId ? (reg?.scope_team_ids[0] ?? HELPDESK_TEAM_ID) : HELPDESK_TEAM_ID;
      } else if (kind === 'staffing') {
        teamId = MANAGEMENT_TEAM_ID;
      } else {
        teamId = data.teamId ?? actor.scope.memberTeamIds[0] ?? actor.scope.leadTeamIds[0] ?? MANAGEMENT_TEAM_ID;
      }
      const { leads, faculty } = await teamSupervisors(tx, teamId);
      // The team that needs help: staffing requests are handled by Management on its behalf.
      const forTeamId =
        kind === 'staffing'
          ? (data.teamId ?? actor.scope.leadTeamIds[0] ?? actor.scope.memberTeamIds[0] ?? null)
          : teamId;
      // Staffing shortages also reach that team's faculty coordinator (§11.3).
      const shortOf = kind === 'staffing' && forTeamId ? (await teamSupervisors(tx, forTeamId)).faculty : [];
      // Urgent incidents are critical escalations for management (§11.4).
      const critical = kind === 'incident' && data.priority === 'urgent' ? await readSuperAdmins(tx, actor.uid) : [];

      const created = await one<{ id: string }>(
        tx,
        `insert into public.assistance_requests (kind, requester_uid, requester_role, requester_name, registration_id,
           team_id, for_team_id, category, description, priority, status, assigned_volunteer_id, operation_id,
           source, channel, event_id)
         values ($1, $2::uuid, $3, $4, $5::uuid, $6, $7, $8, $9, $10, 'open', $11::uuid, $12, $13, $14,
           app.current_event_id()) returning id`,
        [
          kind,
          actor.uid,
          actor.role,
          profile?.displayName || 'Visitor',
          registrationId,
          teamId,
          forTeamId,
          kind === 'staffing' ? 'staffing' : data.category,
          data.description,
          data.priority,
          assignedVolunteerId,
          data.operationId,
          data.source,
          data.channel,
        ],
      );
      const requestId = created!.id;
      await recordUpdate(tx, requestId, {
        action: 'created',
        previousStatus: null,
        newStatus: 'open',
        actorUid: actor.uid,
        actorRole: actor.role,
        note: null,
      });
      await enqueueNotification(tx, {
        recipientUids: assignedVolunteerId
          ? [assignedVolunteerId]
          : [...leads, ...faculty, ...shortOf, ...critical].filter((u) => u !== actor.uid),
        type: kind === 'incident' || data.priority === 'urgent' ? 'escalation' : 'assistance_update',
        entityType: 'assistanceRequest',
        entityId: requestId,
      });
      return { requestId, status: 'open' as AssistanceStatus } satisfies AssistanceMutationResponse;
    }),
);

interface AssistanceRow {
  id: string;
  status: AssistanceStatus;
  requester_uid: string;
  team_id: string;
  priority: string;
  assigned_volunteer_id: string | null;
  escalated_to_faculty_id: string | null;
}

/**
 * For a request escalated again: the people to alert, minus anyone who still has an unread
 * escalation alert for it, so escalating repeatedly (or twice in a row) does not stack up alerts
 * (bug report 4.2). Someone who has read the earlier alert, or a new coordinator, is alerted again.
 */
async function withoutUnreadEscalation(
  tx: Sql,
  requestId: string,
  uids: readonly (string | null | undefined)[],
): Promise<string[]> {
  const wanted = [...new Set(uids.filter((u): u is string => isUuid(u)))];
  if (wanted.length === 0) return [];
  const unread = await tx.query<{ user_id: string }>(
    `select distinct user_id::text as user_id from public.inbox
     where type = 'escalation' and entity_id = $1 and read_at is null and user_id = any($2::uuid[])`,
    [requestId, wanted],
  );
  const already = new Set(unread.map((r) => r.user_id));
  return wanted.filter((u) => !already.has(u));
}

/** Acknowledge, work on, escalate, resolve, cancel or comment on a request. */
export const updateAssistanceRequest = callable(
  FUNCTION_NAMES.updateAssistanceRequest,
  updateAssistanceRequestInput,
  async ({ actor, data }) => {
    if (!isUuid(data.requestId)) throw notFound('Request not found.');
    return db().transaction(async (tx) => {
      const req = await one<AssistanceRow>(
        tx,
        `select * from public.assistance_requests where id = $1::uuid for update`,
        [data.requestId],
      );
      if (!req) throw notFound('Request not found.');
      const decision = evaluateAssistanceAction(
        {
          status: req.status,
          requesterUid: req.requester_uid,
          teamId: req.team_id,
          assignedVolunteerId: req.assigned_volunteer_id,
          escalatedToFacultyId: req.escalated_to_faculty_id,
        },
        data.action,
        actor,
      );
      if (!decision.ok) {
        // Do not reveal requests the caller has no relation to.
        if (decision.code === 'forbidden' && req.requester_uid !== actor.uid) throw notFound('Request not found.');
        throw fromRejection(decision);
      }
      let escalatedTo: string | null = req.escalated_to_faculty_id;
      if (data.action === 'escalate') {
        const { faculty } = await teamSupervisors(tx, req.team_id);
        escalatedTo = data.escalateToFacultyId ?? faculty[0] ?? null;
        if (!escalatedTo) throw failedPrecondition('This team has no faculty coordinator to escalate to yet.');
        const target = isUuid(escalatedTo)
          ? await one<{ role: string }>(tx, `select role from public.profiles where id = $1::uuid`, [escalatedTo])
          : null;
        if (target?.role !== 'faculty') throw failedPrecondition('Escalate to a faculty coordinator.');
      }
      const critical =
        data.action === 'escalate' && req.priority === 'urgent' ? await readSuperAdmins(tx, actor.uid) : [];
      await tx.query(
        `update public.assistance_requests set status = $2, updated_at = now(),
           escalated_to_faculty_id = case when $3 then $4::uuid else escalated_to_faculty_id end,
           escalation_reason = case when $3 then $5 else escalation_reason end,
           resolution = case when $6 then $5 else resolution end,
           resolved_at = case when $6 then now() else resolved_at end,
           resolved_by = case when $6 then $7 else resolved_by end
         where id = $1::uuid`,
        [
          req.id,
          decision.to,
          data.action === 'escalate',
          escalatedTo,
          data.note ?? null,
          data.action === 'resolve',
          actor.uid,
        ],
      );
      await recordUpdate(tx, req.id, {
        action: data.action,
        previousStatus: req.status,
        newStatus: decision.to,
        actorUid: actor.uid,
        actorRole: actor.role,
        note: data.note ?? null,
      });
      const notify =
        data.action === 'escalate'
          ? {
              // Only a repeat escalation is filtered: the first one is news even after an
              // urgent request's own alert at creation.
              recipientUids: req.escalated_to_faculty_id
                ? await withoutUnreadEscalation(tx, req.id, [escalatedTo, ...critical])
                : [escalatedTo, ...critical],
              type: 'escalation' as const,
            }
          : {
              recipientUids: [req.requester_uid, req.assigned_volunteer_id].filter((u) => u !== actor.uid),
              type: 'assistance_update' as const,
            };
      await enqueueNotification(tx, { ...notify, entityType: 'assistanceRequest', entityId: req.id });
      return { requestId: req.id, status: decision.to } satisfies AssistanceMutationResponse;
    });
  },
);
