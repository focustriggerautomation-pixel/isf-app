import type { Actor } from '@isf/shared';
import { isUuid, one, type Sql } from './db';
import { failedPrecondition, notFound } from './errors';

/**
 * Faculty supervision of a team (§9.1, §9.4). One active team-level
 * coordinator per team; replacing them ends the previous assignment (kept as
 * history) and moves the scope.
 */
interface TeamCoordinatorState {
  teamId: string;
  teamName: string;
  newFacultyName: string;
  current: { id: string; facultyUserId: string }[];
}

export async function readTeamCoordinator(
  tx: Sql,
  teamId: string,
  facultyUserId: string,
): Promise<TeamCoordinatorState> {
  if (!isUuid(facultyUserId)) throw notFound('Faculty member not found.');
  const team = await one<{ name: string }>(tx, `select name from public.teams where id = $1 for update`, [teamId]);
  if (!team) throw notFound('Team not found.');
  const faculty = await one<{ role: string; account_status: string; display_name: string }>(
    tx,
    `select role, account_status, display_name from public.profiles where id = $1::uuid`,
    [facultyUserId],
  );
  if (!faculty) throw notFound('Faculty member not found.');
  if (faculty.role !== 'faculty') throw failedPrecondition('Choose a user with the Faculty Coordinator role.');
  if (faculty.account_status !== 'active') throw failedPrecondition('This faculty account is suspended.');
  const current = await tx.query<{ id: string; faculty_user_id: string }>(
    `select id, faculty_user_id from public.coordinator_assignments
     where scope_type = 'team' and scope_id = $1 and status = 'active' for update`,
    [teamId],
  );
  return {
    teamId,
    teamName: team.name,
    newFacultyName: faculty.display_name,
    current: current.map((c) => ({ id: c.id, facultyUserId: c.faculty_user_id })),
  };
}

/** Returns the uids of replaced coordinators. */
export async function writeTeamCoordinator(
  tx: Sql,
  state: TeamCoordinatorState,
  facultyUserId: string,
  actor: Pick<Actor, 'uid'>,
  reason: string | null,
): Promise<string[]> {
  if (state.current.some((c) => c.facultyUserId === facultyUserId)) return []; // already the coordinator
  const replaced: string[] = [];
  for (const prev of state.current) {
    replaced.push(prev.facultyUserId);
    await tx.query(
      `update public.coordinator_assignments set status = 'ended', ended_at = now(), ended_by = $2, end_reason = $3
       where id = $1::uuid`,
      [prev.id, actor.uid, reason],
    );
    await tx.query(
      `update public.profiles set faculty_team_ids = array_remove(faculty_team_ids, $2), updated_at = now()
       where id = $1::uuid`,
      [prev.facultyUserId, state.teamId],
    );
  }
  await tx.query(
    `insert into public.coordinator_assignments (scope_type, scope_id, team_id, faculty_user_id, status, assigned_by, reason)
     values ('team', $1, $1, $2::uuid, 'active', $3, $4)`,
    [state.teamId, facultyUserId, actor.uid, reason],
  );
  await tx.query(
    `update public.teams set faculty_coordinator_ids = array[$2::uuid], updated_at = now() where id = $1`,
    [state.teamId, facultyUserId],
  );
  await tx.query(
    `update public.profiles set faculty_team_ids = array_append(array_remove(faculty_team_ids, $2), $2), updated_at = now()
     where id = $1::uuid`,
    [facultyUserId, state.teamId],
  );
  return replaced;
}
