import {
  email as emailSchema,
  FUNCTION_NAMES,
  importTeamsCsvInput,
  isSuperAdmin,
  ROLE_LABELS,
  TEAM_IMPORT_MAX_ROWS,
  TEAMS,
  type Actor,
  type Role,
  type TeamImportResult,
  type TeamImportRow,
  type TeamPosition,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { authAdmin } from '../core/authAdmin';
import { callable } from '../core/callable';
import { readTeamCoordinator, writeTeamCoordinator } from '../core/coordinators';
import { db } from '../core/db';
import { AppError, failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';
import { readMembership, writeMembership } from '../core/membership';
import { enqueueNotification } from '../core/notify';
import { readProfile } from '../core/profiles';
import { parseCsv } from '../registrations/csv';

type Team = (typeof TEAMS)[number];

const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

const COLUMNS: Record<string, 'team' | 'email' | 'name' | 'position'> = {
  team: 'team',
  teamname: 'team',
  teamid: 'team',
  email: 'email',
  emailaddress: 'email',
  mail: 'email',
  name: 'name',
  fullname: 'name',
  displayname: 'name',
  position: 'position',
  teamrole: 'position',
  role: 'position',
};

/** A team by its ID or its name, ignoring case, spaces and punctuation ("Volunteer & Safety", "safety"). */
const TEAM_BY_KEY = new Map<string, Team>(TEAMS.flatMap((t) => [[key(t.id), t] as const, [key(t.name), t] as const]));

const POSITIONS: Record<string, TeamPosition> = {
  '': 'member',
  member: 'member',
  teammember: 'member',
  volunteer: 'member',
  lead: 'lead',
  teamlead: 'lead',
  leader: 'lead',
  coordinator: 'coordinator',
  facultycoordinator: 'coordinator',
  faculty: 'coordinator',
};

/** Roles that may hold each position; core/membership and core/coordinators enforce the same. */
const FITS: Record<TeamPosition, readonly Role[]> = {
  member: ['volunteer', 'lead', 'desk'],
  lead: ['lead'],
  coordinator: ['faculty'],
};
/** The role a new account, or a visitor, is given for the position. No other role is ever changed here. */
const ROLE_FOR: Record<TeamPosition, Role> = { member: 'volunteer', lead: 'lead', coordinator: 'faculty' };

/**
 * Super Admin: create the operational teams and fill them from the organisers' list (§9.2, §10.3).
 * Columns: team (ID or name, required), email, name, position (member, lead or coordinator;
 * member when empty). A row with only a team creates that team. A person without an account gets one,
 * as with Invite (they set a password through "Forgot password"); a visitor is given the role the
 * position needs. Every other role, and a team's existing coordinator, is left alone and the row is
 * refused with the reason. Each row is applied on its own, so one refused row never undoes another,
 * and importing the same file again changes nothing.
 */
export const importTeamsCsv = callable(
  FUNCTION_NAMES.importTeamsCsv,
  importTeamsCsvInput,
  async ({ actor, data }): Promise<TeamImportResult> => {
    if (!isSuperAdmin(actor)) throw permissionDenied('Only Super Admin can import teams.');
    const [header, ...lines] = parseCsv(data.csv);
    const cols = (header ?? []).map((h) => COLUMNS[key(h)] ?? null);
    if (!cols.includes('team')) {
      throw invalidArgument('The file needs a "team" column, and optionally email, name and position.');
    }
    const records = lines
      .map((cells, i) => {
        const r: Partial<Record<'team' | 'email' | 'name' | 'position', string>> = {};
        cols.forEach((c, j) => {
          if (c) r[c] = (cells[j] ?? '').trim();
        });
        return { row: i + 1, r };
      })
      .filter(({ r }) => Object.values(r).some(Boolean));
    if (records.length > TEAM_IMPORT_MAX_ROWS) {
      throw invalidArgument(`Up to ${TEAM_IMPORT_MAX_ROWS} rows per file; this one has ${records.length}.`);
    }

    let teamsCreated = 0;
    const rows: TeamImportRow[] = [];
    for (const { row, r } of records) {
      const teamText = r.team ?? '';
      const emailText = r.email ?? '';
      const done = (outcome: TeamImportRow['outcome'], message: string | null = null) =>
        rows.push({ row, team: teamText || null, email: emailText || null, outcome, message });

      const team = TEAM_BY_KEY.get(key(teamText));
      if (!team) {
        done(
          'rejected',
          teamText
            ? `"${teamText}" is not one of the eight teams (${TEAMS.map((t) => t.name).join(', ')}).`
            : 'Team is empty.',
        );
        continue;
      }
      const position = POSITIONS[key(r.position ?? '')];
      if (!position) {
        done('rejected', 'Position must be member, lead or coordinator.');
        continue;
      }
      let mail: string | null = null;
      if (emailText) {
        const parsed = emailSchema.safeParse(emailText);
        if (!parsed.success) {
          done('rejected', `"${emailText}" is not a valid e-mail address.`);
          continue;
        }
        mail = parsed.data;
      }
      try {
        const result = await importRow(actor, team, position, mail, r.name ?? '');
        if (result.teamCreated) teamsCreated += 1;
        done(result.teamCreated || result.changed ? 'added' : 'unchanged');
      } catch (error) {
        if (!(error instanceof AppError)) throw error;
        done('rejected', error.message);
      }
    }

    return {
      teamsCreated,
      totals: {
        received: rows.length,
        added: rows.filter((r) => r.outcome === 'added').length,
        unchanged: rows.filter((r) => r.outcome === 'unchanged').length,
        rejected: rows.filter((r) => r.outcome === 'rejected').length,
      },
      rows,
    };
  },
);

async function importRow(
  actor: Actor,
  team: Team,
  position: TeamPosition,
  mail: string | null,
  name: string,
): Promise<{ teamCreated: boolean; changed: boolean }> {
  // The account comes first, outside the transaction, as with Invite.
  let uid: string | null = null;
  let created = false;
  if (mail) {
    let user = await authAdmin().getUserByEmail(mail);
    if (!user) {
      const displayName = name.trim().slice(0, 80);
      if (displayName.length < 2) throw invalidArgument(`A name is needed to create an account for ${mail}.`);
      user = await authAdmin().createUser({ email: mail, displayName });
      created = true;
    }
    uid = user.id;
  }

  return db().transaction(async (tx) => {
    const inserted = await tx.query(
      `insert into public.teams (id, name) values ($1, $2) on conflict (id) do nothing returning id`,
      [team.id, team.name],
    );
    const teamCreated = inserted.length > 0;
    if (teamCreated) {
      await auditInTransaction(tx, {
        actor,
        action: 'team.created',
        entityType: 'team',
        entityId: team.id,
        details: { via: 'team import' },
      });
    }
    if (!uid) return { teamCreated, changed: false };

    const profile = await readProfile(tx, uid, true);
    if (!profile) throw notFound(`The account for ${mail} could not be set up. Try again.`);
    if (profile.accountStatus !== 'active')
      throw failedPrecondition(`${mail} is suspended; reactivate them in Users first.`);
    let role = profile.role;
    let roleChanged = false;
    if (!FITS[position].includes(role)) {
      if (uid === actor.uid) throw failedPrecondition('You cannot change your own role.');
      if (!created && role !== 'visitor') {
        throw failedPrecondition(`${mail} is a ${ROLE_LABELS[role]}; change their role in Users first.`);
      }
      const from = role;
      role = ROLE_FOR[position];
      await tx.query(`update public.profiles set role = $2, caps = '{}', updated_at = now() where id = $1::uuid`, [
        uid,
        role,
      ]);
      await auditInTransaction(tx, {
        actor,
        action: created ? 'user.invited' : 'user.role_change',
        entityType: 'user',
        entityId: uid,
        details: { fromRole: created ? null : from, toRole: role, teams: team.id, via: 'team import' },
      });
      roleChanged = true;
    }

    let placed: boolean;
    if (position === 'coordinator') {
      const state = await readTeamCoordinator(tx, team.id, uid);
      if (state.current.some((c) => c.facultyUserId === uid)) {
        placed = false;
      } else if (state.current.length) {
        throw failedPrecondition(`${team.name} already has a faculty coordinator; change it on the team's screen.`);
      } else {
        await writeTeamCoordinator(tx, state, uid, actor, 'Team import');
        await auditInTransaction(tx, {
          actor,
          action: 'coordinator.reassigned',
          entityType: 'team',
          entityId: team.id,
          details: { from: '', to: uid, tasksMoved: 0, reason: 'Team import' },
        });
        placed = true;
      }
    } else {
      placed = await writeMembership(tx, await readMembership(tx, team.id, uid, position, role), 'add', actor);
      if (placed) {
        await auditInTransaction(tx, {
          actor,
          action: 'team.member_added',
          entityType: 'team',
          entityId: team.id,
          details: { userId: uid, membershipRole: position, reason: 'Team import' },
        });
      }
    }
    if (placed) {
      await enqueueNotification(tx, {
        recipientUids: [uid],
        type: 'supervision_assigned',
        entityType: 'team',
        entityId: team.id,
      });
    }
    return { teamCreated, changed: placed || roleChanged };
  });
}
