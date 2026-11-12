import type { Actor, Role } from '@isf/shared';
import { isUuid, one, type Sql } from './db';
import { failedPrecondition, notFound } from './errors';

/**
 * Team membership changes keep three views in step: the history-preserving
 * `team_memberships` records, the team row's arrays, and the user's scope
 * arrays on their profile (read by RLS). The staff directory follows the
 * profile through its trigger.
 */
interface MembershipState {
  teamId: string;
  userId: string;
  membershipRole: 'member' | 'lead';
  teamName: string;
  userRole: Role;
  activeId: string | null;
}

export async function readMembership(
  tx: Sql,
  teamId: string,
  userId: string,
  membershipRole: 'member' | 'lead',
  /** Pass when the user's profile is being written in the same transaction. */
  knownUserRole?: Role,
): Promise<MembershipState> {
  if (!isUuid(userId)) throw notFound('User not found.');
  const team = await one<{ name: string }>(tx, `select name from public.teams where id = $1 for update`, [teamId]);
  if (!team) throw notFound('Team not found.');
  let userRole = knownUserRole;
  if (!userRole) {
    const user = await one<{ role: Role }>(tx, `select role from public.profiles where id = $1::uuid`, [userId]);
    if (!user) throw notFound('User not found.');
    userRole = user.role;
  }
  const active = await one<{ id: string }>(
    tx,
    `select id from public.team_memberships
     where team_id = $1 and user_id = $2::uuid and membership_role = $3 and status = 'active' limit 1`,
    [teamId, userId, membershipRole],
  );
  return { teamId, userId, membershipRole, teamName: team.name, userRole, activeId: active?.id ?? null };
}

const LEAD_ROLES: readonly Role[] = ['lead'];
const MEMBER_ROLES: readonly Role[] = ['volunteer', 'lead', 'desk'];

/** Returns true when something changed. Never deletes: removal ends the record. */
export async function writeMembership(
  tx: Sql,
  state: MembershipState,
  action: 'add' | 'remove',
  actor: Pick<Actor, 'uid'>,
  reason: string | null = null,
): Promise<boolean> {
  const teamArray = state.membershipRole === 'lead' ? 'lead_user_ids' : 'member_user_ids';
  const scopeArray = state.membershipRole === 'lead' ? 'lead_team_ids' : 'member_team_ids';

  if (action === 'add') {
    const allowed = state.membershipRole === 'lead' ? LEAD_ROLES : MEMBER_ROLES;
    if (!allowed.includes(state.userRole)) {
      throw failedPrecondition(
        state.membershipRole === 'lead'
          ? 'Only users with the Team Lead role can lead a team.'
          : 'Only volunteers, team leads and desk staff can be team members.',
      );
    }
    if (state.activeId) return false;
    await tx.query(
      `insert into public.team_memberships (team_id, user_id, membership_role, status, started_by)
       values ($1, $2::uuid, $3, 'active', $4)`,
      [state.teamId, state.userId, state.membershipRole, actor.uid],
    );
    await tx.query(
      `update public.teams set ${teamArray} = array_append(array_remove(${teamArray}, $2::uuid), $2::uuid),
       updated_at = now() where id = $1`,
      [state.teamId, state.userId],
    );
    await tx.query(
      `update public.profiles set ${scopeArray} = array_append(array_remove(${scopeArray}, $2), $2),
       updated_at = now() where id = $1::uuid`,
      [state.userId, state.teamId],
    );
    return true;
  }

  if (!state.activeId) return false;
  await tx.query(
    `update public.team_memberships set status = 'ended', ended_at = now(), ended_by = $2, end_reason = $3
     where id = $1::uuid`,
    [state.activeId, actor.uid, reason],
  );
  await tx.query(
    `update public.teams set ${teamArray} = array_remove(${teamArray}, $2::uuid), updated_at = now() where id = $1`,
    [state.teamId, state.userId],
  );
  await tx.query(
    `update public.profiles set ${scopeArray} = array_remove(${scopeArray}, $2), updated_at = now() where id = $1::uuid`,
    [state.userId, state.teamId],
  );
  return true;
}
