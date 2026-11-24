/**
 * Backend operation responses. Request payloads are the zod-inferred
 * types in `schemas/`. Instants travel as ISO-8601 UTC strings.
 */
import type {
  AssistanceStatus,
  CheckInStatus,
  RegistrationCategory,
  RegistrationStatus,
  Role,
  TaskStatus,
} from '../constants';

export interface CreateRegistrationResponse {
  registrationId: string;
  referenceCode: string;
  status: RegistrationStatus;
  /** True when an existing registration for this source was returned (dedupe). */
  existing: boolean;
}

export interface LinkRegistrationResponse {
  registrationId: string;
  referenceCode: string;
}

export interface ChangeRegistrationStatusResponse {
  registrationId: string;
  status: RegistrationStatus;
  version: number;
  passIssued: boolean;
}

export interface ImportRowResult {
  row: number;
  sourceRecordId: string | null;
  outcome: 'created' | 'updated' | 'unchanged' | 'stale' | 'rejected';
  registrationId: string | null;
  message?: string;
}

export interface ImportResponse {
  jobId: string;
  totals: { received: number; created: number; updated: number; unchanged: number; stale: number; rejected: number };
  results: ImportRowResult[];
}

export interface TeamImportRow {
  /** 1-based data row (the header is not counted). */
  row: number;
  team: string | null;
  email: string | null;
  /** added: the team was created or the person placed; unchanged: already so; rejected: see message. */
  outcome: 'added' | 'unchanged' | 'rejected';
  message: string | null;
}

export interface TeamImportResult {
  teamsCreated: number;
  totals: { received: number; added: number; unchanged: number; rejected: number };
  rows: TeamImportRow[];
}

/** Minimised registration view returned to the desk (§3.4, §13.3). */
export interface DeskRegistrationView {
  registrationId: string;
  referenceCode: string;
  fullName: string;
  organisation: string | null;
  category: RegistrationCategory;
  status: RegistrationStatus;
  checkInStatus: CheckInStatus;
  checkedInAt: string | null;
  volunteerName: string | null;
  volunteerUserId: string | null;
  /** Last 4 digits only, for identity confirmation. */
  phoneLast4: string | null;
  pickupRequired: boolean;
}

export interface CheckInResponse {
  outcome: 'checked_in' | 'already_checked_in';
  checkedInAt: string;
  checkedInByName: string | null;
  registration: DeskRegistrationView;
}

export interface SearchRegistrationsResponse {
  results: DeskRegistrationView[];
}

export interface AssignmentResponse {
  assignmentId: string;
  previousAssignmentId: string | null;
}

export interface TaskMutationResponse {
  taskId: string;
  status: TaskStatus;
  version: number;
}

export interface AssistanceMutationResponse {
  requestId: string;
  status: AssistanceStatus;
}

export interface PublishResponse {
  id: string;
  version: number;
}

export interface DashboardStats {
  generatedAt: string;
  registrations: { total: number; approved: number; pending: number; checkedIn: number };
  volunteers: { active: number };
  tasks: { open: number; completed: number; overdue: number; blocked: number; awaitingReview: number };
  assistance: { pending: number; escalated: number };
  teams: {
    teamId: string;
    name: string;
    status: 'active' | 'inactive';
    members: number;
    openTasks: number;
    blockedTasks: number;
    overdueTasks: number;
    completedTasks: number;
    staffingRequests: number;
  }[];
}

export interface ExportReportResponse {
  jobId: string;
  fileName: string;
  mimeType: 'text/csv';
  rowCount: number;
  /** True when the result hit MAX_EXPORT_ROWS. */
  truncated: boolean;
  csv: string;
}

export interface InviteUserResponse {
  uid: string;
  created: boolean;
}

export interface SetUserRoleResponse {
  uid: string;
  role: Role;
}
