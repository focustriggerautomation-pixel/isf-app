import { EMPTY_SCOPE, ROLES, type Capability, type Role, type UserPreferences, type UserScope } from '@isf/shared';
import { one, type Sql } from './db';

/** A profile row as the handlers use it (camelCase, like the shared UserProfile). */
export interface ProfileRecord {
  id: string;
  displayName: string;
  email: string;
  phone: string | null;
  role: Role;
  caps: Capability[];
  accountStatus: 'active' | 'suspended';
  scope: UserScope;
  preferences: UserPreferences;
}

interface ProfileRow {
  id: string;
  display_name: string;
  email: string;
  phone: string | null;
  role: string;
  caps: string[];
  account_status: string;
  member_team_ids: string[];
  lead_team_ids: string[];
  faculty_team_ids: string[];
  pref_notifications: boolean;
  pref_share_contact: boolean;
}

const asRole = (v: string): Role => ((ROLES as readonly string[]).includes(v) ? (v as Role) : 'visitor');

function toProfile(r: ProfileRow): ProfileRecord {
  return {
    id: r.id,
    displayName: r.display_name,
    email: r.email,
    phone: r.phone,
    role: asRole(r.role),
    caps: (r.caps ?? []) as Capability[],
    accountStatus: r.account_status === 'suspended' ? 'suspended' : 'active',
    scope: {
      memberTeamIds: r.member_team_ids ?? EMPTY_SCOPE.memberTeamIds,
      leadTeamIds: r.lead_team_ids ?? EMPTY_SCOPE.leadTeamIds,
      facultyTeamIds: r.faculty_team_ids ?? EMPTY_SCOPE.facultyTeamIds,
    },
    preferences: { notifications: r.pref_notifications, shareContactWithVisitors: r.pref_share_contact },
  };
}

/** Load a profile; pass `forUpdate` inside a transaction to lock the row. */
export async function readProfile(sql: Sql, uid: string, forUpdate = false): Promise<ProfileRecord | null> {
  const row = await one<ProfileRow>(
    sql,
    `select * from public.profiles where id = $1::uuid${forUpdate ? ' for update' : ''}`,
    [uid],
  );
  return row ? toProfile(row) : null;
}
