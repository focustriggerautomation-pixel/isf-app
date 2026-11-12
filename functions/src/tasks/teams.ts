import { canManageTeams, FUNCTION_NAMES, setTeamMembershipInput, updateTeamInput } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, permissionDenied } from '../core/errors';
import { readMembership, writeMembership } from '../core/membership';
import { enqueueNotification } from '../core/notify';

/** Configure a team's name, description, status and settings (§10.3). */
export const updateTeam = callable(FUNCTION_NAMES.updateTeam, updateTeamInput, async ({ actor, data }) => {
  if (!canManageTeams(actor)) throw permissionDenied('Only Super Admin can configure teams.');
  return db().transaction(async (tx) => {
    const team = await one(tx, `select id from public.teams where id = $1 for update`, [data.teamId]);
    if (!team) throw failedPrecondition('Team not found.');
    const changes: [string, unknown][] = [];
    if (data.name !== undefined) changes.push(['name', data.name]);
    if (data.description !== undefined) changes.push(['description', data.description]);
    if (data.status !== undefined) changes.push(['status', data.status]);
    if (data.settings?.leadsCanApproveTasks !== undefined) {
      changes.push(['leads_can_approve_tasks', data.settings.leadsCanApproveTasks]);
    }
    await tx.query(
      `update public.teams set ${[...changes.map(([c], i) => `${c} = $${i + 2}`), 'updated_at = now()'].join(', ')}
       where id = $1`,
      [data.teamId, ...changes.map(([, v]) => v)],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'team.updated',
      entityType: 'team',
      entityId: data.teamId,
      details: { fields: changes.map(([c]) => c).join(',') },
    });
    return { ok: true as const };
  });
});

/**
 * Add or remove a team member or lead (§10.3). Membership history is kept;
 * a member with open task assignments in the team must have them reassigned
 * first so no task silently loses its volunteer.
 */
export const setTeamMembership = callable(
  FUNCTION_NAMES.setTeamMembership,
  setTeamMembershipInput,
  async ({ actor, data }) => {
    if (!canManageTeams(actor)) throw permissionDenied('Only Super Admin can change team membership.');
    return db().transaction(async (tx) => {
      const state = await readMembership(tx, data.teamId, data.userId, data.membershipRole);
      if (data.action === 'remove' && data.membershipRole === 'member') {
        const open = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from public.task_assignments a join public.tasks t on t.id = a.task_id
           where a.volunteer_user_id = $1::uuid and a.team_id = $2 and a.status = 'active'
             and t.status not in ('completed', 'cancelled')`,
          [data.userId, data.teamId],
        );
        if (open && open.n > 0) {
          throw failedPrecondition(`Reassign this member's ${open.n} open task(s) in the team first.`);
        }
      }
      const changed = await writeMembership(tx, state, data.action, actor, data.reason ?? null);
      if (changed) {
        await auditInTransaction(tx, {
          actor,
          action: data.action === 'add' ? 'team.member_added' : 'team.member_removed',
          entityType: 'team',
          entityId: data.teamId,
          details: { userId: data.userId, membershipRole: data.membershipRole, reason: data.reason ?? null },
        });
        await enqueueNotification(tx, {
          recipientUids: [data.userId],
          type: 'supervision_assigned',
          entityType: 'team',
          entityId: data.teamId,
        });
      }
      return { ok: true as const, changed };
    });
  },
);
