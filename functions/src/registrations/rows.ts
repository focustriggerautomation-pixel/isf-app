/** Registration row shape used across the registration and check-in handlers. */
export interface RegistrationRow {
  id: string;
  reference_code: string;
  source_system: string;
  source_record_id: string;
  source_updated_at: Date | null;
  source_category: string | null;
  owner_uid: string | null;
  full_name: string;
  organisation: string | null;
  category: string;
  status: string;
  status_source: 'source' | 'app';
  check_in_status: string;
  checked_in_at: Date | null;
  active_assignment_id: string | null;
  active_volunteer_id: string | null;
  scope_team_ids: string[];
  sync_status: string;
  version: number;
}

export interface ArrivalJson {
  mode: string | null;
  expectedAt: string | null;
  pickupRequired: boolean;
  pickupPoint: string | null;
  notes: string | null;
}

export interface ContactRow {
  registration_id: string;
  email: string | null;
  email_lower: string | null;
  phone: string | null;
  arrival: Partial<ArrivalJson> | null;
  accommodation_notes: string | null;
  accessibility_needs: string | null;
}

export const EMPTY_ARRIVAL: ArrivalJson = {
  mode: null,
  expectedAt: null,
  pickupRequired: false,
  pickupPoint: null,
  notes: null,
};
