import type { DeskRegistrationView, RegistrationCategory, RegistrationStatus, CheckInStatus } from '@isf/shared';
import type { Sql } from '../core/db';

/** Columns `deskView` needs; select them with `DESK_VIEW_SELECT`. */
export interface DeskViewRow {
  id: string;
  reference_code: string;
  full_name: string;
  organisation: string | null;
  category: string;
  status: string;
  check_in_status: string;
  checked_in_at: Date | null;
  active_volunteer_id: string | null;
  owner_uid: string | null;
  scope_team_ids: string[];
  version: number;
  phone: string | null;
  pickup_required: boolean | null;
  volunteer_name: string | null;
}

/** Registration + contact + current volunteer's name, for `r` = registrations. */
export const DESK_VIEW_SELECT = `
  select r.id, r.reference_code, r.full_name, r.organisation, r.category, r.status, r.check_in_status,
    r.checked_in_at, r.active_volunteer_id, r.owner_uid, r.scope_team_ids, r.version,
    c.phone, (c.arrival ->> 'pickupRequired')::boolean as pickup_required,
    sd.display_name as volunteer_name
  from public.registrations r
  left join public.registration_contacts c on c.registration_id = r.id
  left join public.staff_directory sd on sd.user_id = r.active_volunteer_id`;

export async function readDeskViewRow(tx: Sql, registrationId: string, forUpdate = false): Promise<DeskViewRow | null> {
  const rows = await tx.query<DeskViewRow>(
    `${DESK_VIEW_SELECT} where r.id = $1::uuid${forUpdate ? ' for update of r' : ''}`,
    [registrationId],
  );
  return rows[0] ?? null;
}

/** Minimised view for the registration desk (§3.4, §13.3): no e-mail, no full phone. */
export function deskView(row: DeskViewRow): DeskRegistrationView {
  const digits = row.phone?.replace(/\D/g, '') ?? '';
  return {
    registrationId: row.id,
    referenceCode: row.reference_code,
    fullName: row.full_name,
    organisation: row.organisation,
    category: row.category as RegistrationCategory,
    status: row.status as RegistrationStatus,
    checkInStatus: row.check_in_status as CheckInStatus,
    checkedInAt: row.checked_in_at ? new Date(row.checked_in_at).toISOString() : null,
    volunteerName: row.volunteer_name,
    volunteerUserId: row.active_volunteer_id,
    phoneLast4: digits.length >= 4 ? digits.slice(-4) : null,
    pickupRequired: row.pickup_required === true,
  };
}
