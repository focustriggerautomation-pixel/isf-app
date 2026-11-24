/**
 * Shared constants for the mobile app and the backend (Edge Functions). Values here are the
 * single definition of roles, statuses and teams (spec §3, §8, §9).
 */

/**
 * `jury` came with the jury evaluation panel; `startup` and `speaker` are the other roles the team
 * added (R-08, OS-19). None of the three is staff.
 */
export const ROLES = [
  'visitor',
  'volunteer',
  'faculty',
  'desk',
  'lead',
  'super_admin',
  'jury',
  'startup',
  'speaker',
] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = ['volunteer', 'faculty', 'desk', 'lead', 'super_admin'] as const satisfies readonly Role[];

/** Roles that register for the event and get a pass (R-08: startups and exhibitors register like visitors). */
export const REGISTRANT_ROLES = ['visitor', 'startup'] as const satisfies readonly Role[];
export const isRegistrantRole = (role: Role): boolean => (REGISTRANT_ROLES as readonly Role[]).includes(role);

export const ROLE_LABELS: Record<Role, string> = {
  visitor: 'Visitor',
  volunteer: 'Volunteer',
  faculty: 'Faculty Coordinator',
  desk: 'Registration Desk',
  lead: 'Team Lead',
  super_admin: 'Super Admin',
  jury: 'Jury Member',
  startup: 'Startup / Exhibitor',
  speaker: 'Speaker / Mentor',
};

/** Fine-grained grants for the "if authorised" cells of the matrix (§4). */
export const CAPABILITIES = ['assignVisitors', 'approveTasks', 'approveHelpdeskContent'] as const;
export type Capability = (typeof CAPABILITIES)[number];

export const CAPABILITY_LABELS: Record<Capability, string> = {
  assignVisitors: 'Assign volunteers to visitors',
  approveTasks: 'Approve team tasks',
  approveHelpdeskContent: 'Approve and publish AI Help Desk answers',
};

/** Which role may hold which capability. */
export const CAPABILITY_ROLES: Record<Capability, readonly Role[]> = {
  // No longer granted per person: every desk account assigns volunteers (owner decision, 24 Nov 2026).
  // Kept so profiles that still hold it stay valid.
  assignVisitors: [],
  approveTasks: ['lead'],
  // Content approver (R-08); who holds it is for the organisers to name (HQ-09).
  approveHelpdeskContent: ['faculty', 'desk', 'lead'],
};

export const ACCOUNT_STATUSES = ['active', 'suspended'] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** The eight operational teams (§9.2). IDs are stable slugs. */
export const TEAMS = [
  { id: 'management', name: 'Management & Coordination' },
  { id: 'registration', name: 'Registration & Helpdesk' },
  { id: 'hospitality', name: 'Hospitality & Accommodation' },
  { id: 'transport', name: 'Transport & Logistics' },
  { id: 'food', name: 'Food & Facilities' },
  { id: 'programme', name: 'Programme & Event Operations' },
  { id: 'media', name: 'Media, Social Media & Design' },
  { id: 'safety', name: 'Volunteer & Safety' },
] as const;
export type TeamId = (typeof TEAMS)[number]['id'];
export const TEAM_IDS = TEAMS.map((t) => t.id) as unknown as readonly [TeamId, ...TeamId[]];
/** Rows per team import file (importTeamsCsv). */
export const TEAM_IMPORT_MAX_ROWS = 500;
/** A person's place in a team in the team import: member or lead (team_memberships) or faculty coordinator. */
export const TEAM_POSITIONS = ['member', 'lead', 'coordinator'] as const;
export type TeamPosition = (typeof TEAM_POSITIONS)[number];
/** Team that handles visitors without an assigned volunteer. */
export const HELPDESK_TEAM_ID: TeamId = 'registration';
/** Team that receives staffing requests. */
export const MANAGEMENT_TEAM_ID: TeamId = 'management';

export const REGISTRATION_STATUSES = [
  'draft',
  'submitted',
  'under_review',
  'approved',
  'rejected',
  'waitlisted',
  'cancelled',
] as const;
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

export const REGISTRATION_STATUS_LABELS: Record<RegistrationStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  under_review: 'Under review',
  approved: 'Approved',
  rejected: 'Rejected',
  waitlisted: 'Waitlisted',
  cancelled: 'Cancelled',
};

export const REGISTRATION_CATEGORIES = [
  'delegate',
  'student',
  'startup_founder',
  'investor',
  'mentor',
  'faculty_guest',
  'media',
  'other',
] as const;
export type RegistrationCategory = (typeof REGISTRATION_CATEGORIES)[number];

export const REGISTRATION_CATEGORY_LABELS: Record<RegistrationCategory, string> = {
  delegate: 'Delegate',
  student: 'Student',
  startup_founder: 'Startup founder',
  investor: 'Investor',
  mentor: 'Mentor',
  faculty_guest: 'Faculty guest',
  media: 'Media',
  other: 'Other',
};

/** How the website groups programme sessions; shown as a chip on Schedule. */
export const SESSION_KINDS = [
  'ceremony',
  'roundtable',
  'pitch',
  'breakout',
  'networking',
  'cultural',
  'excursion',
] as const;
export type SessionKind = (typeof SESSION_KINDS)[number];

export const SESSION_KIND_LABELS: Record<SessionKind, string> = {
  ceremony: 'Ceremony',
  roundtable: 'Roundtable',
  pitch: 'Pitches',
  breakout: 'Breakout',
  networking: 'Networking',
  cultural: 'Cultural',
  excursion: 'Excursion',
};

/** A speaker's part in a session. */
export const SPEAKER_ROLES = ['chief_guest', 'keynote', 'moderator', 'panelist', 'speaker'] as const;
export type SpeakerRole = (typeof SPEAKER_ROLES)[number];

export const SPEAKER_ROLE_LABELS: Record<SpeakerRole, string> = {
  chief_guest: 'Chief guest',
  keynote: 'Keynote',
  moderator: 'Moderator',
  panelist: 'Panellist',
  speaker: 'Speaker',
};

export const SOURCE_SYSTEMS = ['mobile', 'website', 'csv_import', 'api'] as const;
export type SourceSystem = (typeof SOURCE_SYSTEMS)[number];

export const CHECKIN_STATUSES = ['not_checked_in', 'checked_in', 'reversed'] as const;
export type CheckInStatus = (typeof CHECKIN_STATUSES)[number];

export const CHECKIN_STATUS_LABELS: Record<CheckInStatus, string> = {
  not_checked_in: 'Not checked in',
  checked_in: 'Checked in',
  reversed: 'Check-in reversed',
};

export const TASK_STATUSES = [
  'draft',
  'assigned',
  'accepted',
  'in_progress',
  'blocked',
  'submitted',
  'completed',
  'cancelled',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  draft: 'Draft',
  assigned: 'Assigned',
  accepted: 'Acknowledged',
  in_progress: 'In progress',
  blocked: 'Blocked',
  submitted: 'Submitted for review',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export const TASK_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

/** Tasks that still need work (dashboard "open"). */
export const OPEN_TASK_STATUSES: readonly TaskStatus[] = [
  'assigned',
  'accepted',
  'in_progress',
  'blocked',
  'submitted',
];
/** Tasks that count as overdue once their deadline passes (submitted work waits on the reviewer instead). */
export const OVERDUE_TASK_STATUSES: readonly TaskStatus[] = ['assigned', 'accepted', 'in_progress', 'blocked'];

export const ASSISTANCE_KINDS = ['assistance', 'incident', 'staffing'] as const;
export type AssistanceKind = (typeof ASSISTANCE_KINDS)[number];

/** Origin of a help request (R-05, HDP-08 section 2). The website has no login, so no website channel. */
export const ASSISTANCE_SOURCES = ['app', 'helpdesk'] as const;
export const ASSISTANCE_CHANNELS = ['app', 'whatsapp'] as const;

export const ASSISTANCE_CATEGORIES = [
  'general',
  'directions',
  'schedule',
  'transport',
  'accommodation',
  'food',
  'medical',
  'safety',
  'lost_and_found',
  'technical',
  'staffing',
  'other',
] as const;
export type AssistanceCategory = (typeof ASSISTANCE_CATEGORIES)[number];

export const ASSISTANCE_STATUSES = [
  'open',
  'acknowledged',
  'in_progress',
  'escalated',
  'resolved',
  'cancelled',
] as const;
export type AssistanceStatus = (typeof ASSISTANCE_STATUSES)[number];

/** Requests nobody has closed yet (dashboard "pending"). */
export const UNRESOLVED_ASSISTANCE_STATUSES: readonly AssistanceStatus[] = [
  'open',
  'acknowledged',
  'in_progress',
  'escalated',
];

export const ASSISTANCE_PRIORITIES = ['normal', 'high', 'urgent'] as const;
export type AssistancePriority = (typeof ASSISTANCE_PRIORITIES)[number];

export const PUBLICATION_STATUSES = ['published', 'withdrawn'] as const;
export type PublicationStatus = (typeof PUBLICATION_STATUSES)[number];

export const ANNOUNCEMENT_PRIORITIES = ['normal', 'important'] as const;
export type AnnouncementPriority = (typeof ANNOUNCEMENT_PRIORITIES)[number];

/**
 * Events live in the database (R-07, table public.events); one is current. The app's date and time
 * helpers are IST-only, so every event uses this timezone for now (a database check enforces it).
 */
export const EVENT_TIMEZONE = 'Asia/Kolkata';
/** IST has no daylight saving: a fixed +05:30 offset. */
export const EVENT_UTC_OFFSET_MINUTES = 330;

/** Private Storage bucket for task evidence photos (`taskEvidence/{taskId}/{uid}/…`). */
export const EVIDENCE_BUCKET = 'evidence';

/** Backend operation names (routed by the `api` Edge Function). */
export const FUNCTION_NAMES = {
  setUserRole: 'setUserRole',
  inviteUser: 'inviteUser',
  setAccountStatus: 'setAccountStatus',
  createRegistration: 'createRegistration',
  updateMyRegistration: 'updateMyRegistration',
  linkRegistration: 'linkRegistration',
  changeRegistrationStatus: 'changeRegistrationStatus',
  importRegistrationsCsv: 'importRegistrationsCsv',
  checkIn: 'checkIn',
  reverseCheckIn: 'reverseCheckIn',
  searchRegistrations: 'searchRegistrations',
  assignVolunteer: 'assignVolunteer',
  reassignVolunteer: 'reassignVolunteer',
  endAssignment: 'endAssignment',
  createAssistanceRequest: 'createAssistanceRequest',
  updateAssistanceRequest: 'updateAssistanceRequest',
  createTask: 'createTask',
  updateTask: 'updateTask',
  assignTask: 'assignTask',
  transitionTask: 'transitionTask',
  approveTask: 'approveTask',
  addTaskNote: 'addTaskNote',
  reassignCoordinator: 'reassignCoordinator',
  updateTeam: 'updateTeam',
  setTeamMembership: 'setTeamMembership',
  importTeamsCsv: 'importTeamsCsv',
  upsertShift: 'upsertShift',
  recordAttendance: 'recordAttendance',
  publishSession: 'publishSession',
  withdrawSession: 'withdrawSession',
  publishAnnouncement: 'publishAnnouncement',
  withdrawAnnouncement: 'withdrawAnnouncement',
  getDashboardStats: 'getDashboardStats',
  exportReport: 'exportReport',
  updateMyProfile: 'updateMyProfile',
  saveFaq: 'saveFaq',
  saveVenue: 'saveVenue',
  saveSpeaker: 'saveSpeaker',
  withdrawSpeaker: 'withdrawSpeaker',
  setSessionSpeakers: 'setSessionSpeakers',
  updateEventInfo: 'updateEventInfo',
  saveHelpdeskItem: 'saveHelpdeskItem',
  withdrawHelpdeskItem: 'withdrawHelpdeskItem',
  rebuildHelpdeskPack: 'rebuildHelpdeskPack',
  importHelpdeskAnswers: 'importHelpdeskAnswers',
  importGoldenQuestions: 'importGoldenQuestions',
  requestHelpdeskScan: 'requestHelpdeskScan',
  getHelpdeskHealth: 'getHelpdeskHealth',
  setHelpdeskMode: 'setHelpdeskMode',
  saveHelpdeskIncident: 'saveHelpdeskIncident',
  listHelpdeskIncidents: 'listHelpdeskIncidents',
  getEventReview: 'getEventReview',
  getHelpdeskReadiness: 'getHelpdeskReadiness',
  listWhatsAppTakeovers: 'listWhatsAppTakeovers',
  getWhatsAppTakeover: 'getWhatsAppTakeover',
  claimWhatsAppTakeover: 'claimWhatsAppTakeover',
  replyWhatsAppTakeover: 'replyWhatsAppTakeover',
  closeWhatsAppTakeover: 'closeWhatsAppTakeover',
  createEvent: 'createEvent',
  updateEvent: 'updateEvent',
  setCurrentEvent: 'setCurrentEvent',
  setWorkingEvent: 'setWorkingEvent',
  setMyConsent: 'setMyConsent',
  createDataRequest: 'createDataRequest',
  updateDataRequest: 'updateDataRequest',
  deleteMyAccount: 'deleteMyAccount',
  upsertJuryRound: 'upsertJuryRound',
  setJuryRoundStatus: 'setJuryRoundStatus',
  setJuryPanel: 'setJuryPanel',
  upsertJuryCriterion: 'upsertJuryCriterion',
  deleteJuryCriterion: 'deleteJuryCriterion',
  upsertJuryEntry: 'upsertJuryEntry',
  deleteJuryEntry: 'deleteJuryEntry',
  importJuryEntries: 'importJuryEntries',
  saveJuryScore: 'saveJuryScore',
  declareJuryConflict: 'declareJuryConflict',
  reopenJuryScore: 'reopenJuryScore',
  exportJuryResults: 'exportJuryResults',
} as const;
export type FunctionName = (typeof FUNCTION_NAMES)[keyof typeof FUNCTION_NAMES];

/**
 * Operations the app may queue while offline (§12.3). Everything else —
 * role changes, registration status, check-in, assignments, approvals,
 * coordinator reassignment, publishing, exports — must run online.
 */
export const QUEUEABLE_OPERATIONS = [
  FUNCTION_NAMES.transitionTask,
  FUNCTION_NAMES.addTaskNote,
  FUNCTION_NAMES.recordAttendance,
  FUNCTION_NAMES.createAssistanceRequest,
  FUNCTION_NAMES.updateMyProfile,
] as const satisfies readonly FunctionName[];
export type QueueableOperation = (typeof QUEUEABLE_OPERATIONS)[number];

/** Task actions a volunteer may queue offline. Reviewer and manager actions never queue. */
export const QUEUEABLE_TASK_ACTIONS = ['acknowledge', 'start', 'block', 'submit', 'complete'] as const;

export const EXPORT_TYPES = [
  'registrations',
  'checkins',
  'volunteer_roster',
  'tasks',
  'attendance',
  'travel',
  'assistance',
  'category_summary',
] as const;
export type ExportType = (typeof EXPORT_TYPES)[number];

export const EXPORT_TYPE_LABELS: Record<ExportType, { title: string; description: string }> = {
  registrations: {
    title: 'Registration list',
    description: 'Reference, name, category, status, check-in (no contact data)',
  },
  checkins: { title: 'Check-in report', description: 'Who was checked in, when, how and by whom' },
  volunteer_roster: { title: 'Volunteer roster', description: 'Staff accounts with role, teams and phone' },
  tasks: { title: 'Team and task report', description: 'Tasks with team, status, deadline and assignees' },
  attendance: { title: 'Shift attendance', description: 'Shifts with each assignee’s attendance' },
  travel: {
    title: 'Travel and pickup list',
    description: 'Restricted: arrival details and phone for approved visitors',
  },
  assistance: {
    title: 'Assistance and incidents',
    description: 'Restricted: requests and incidents without requester names',
  },
  category_summary: { title: 'Category summary', description: 'Registrations by category and status' },
};

/** Exports with personal travel data or incident details: a reason is required and audited (§10.6). */
export const RESTRICTED_EXPORT_TYPES: readonly ExportType[] = ['travel', 'assistance'];

/** How each dashboard indicator is computed (§10.1 "documented definitions"). */
export const DASHBOARD_DEFINITIONS = {
  registrations: 'All registrations except drafts.',
  approved: 'Registrations with status Approved.',
  pending: 'Registrations Submitted or Under review.',
  checkedIn: 'Registrations currently checked in (reversed check-ins excluded).',
  activeVolunteers: 'Volunteer accounts that are active (not suspended).',
  openTasks: 'Tasks assigned, accepted, in progress, blocked or submitted for review.',
  overdueTasks: 'Tasks not yet submitted whose deadline has passed.',
  blockedTasks: 'Tasks with status Blocked.',
  awaitingReview: 'Tasks submitted and waiting for a reviewer.',
  completedTasks: 'Tasks completed (approved, where review is required).',
  pendingAssistance: 'Assistance requests open, acknowledged, in progress or escalated.',
  escalated: 'Assistance requests escalated to a faculty coordinator.',
  staffingRequests: 'Unresolved staffing requests raised for the team.',
  members: 'Current team members and leads.',
} as const;

/** Upper bound on rows in one export; larger results are truncated and flagged. */
export const MAX_EXPORT_ROWS = 5000;

/** Idempotency records expire after this many days (TTL policy on expiresAt). */
export const IDEMPOTENCY_TTL_DAYS = 7;

export const NOTIFICATION_TYPES = [
  'registration_status',
  'assignment_changed',
  'schedule_changed',
  'announcement',
  'assistance_update',
  'task_assigned',
  'task_changed',
  'task_review_requested',
  'task_review_result',
  'task_blocked',
  'task_overdue',
  'shift_assigned',
  'shift_reminder',
  'supervision_assigned',
  'escalation',
  'integration_failed',
  'registration_exception',
  'security_change',
  'jury_assigned',
  'jury_round_opened',
  'jury_score_reopened',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

/** Jury evaluation (pitch judging). */
export const JURY_ROUND_STATUSES = ['draft', 'open', 'closed'] as const;
export type JuryRoundStatus = (typeof JURY_ROUND_STATUSES)[number];

export const JURY_ROUND_STATUS_LABELS: Record<JuryRoundStatus, string> = {
  draft: 'Setting up',
  open: 'Open for scoring',
  closed: 'Closed',
};

export const JURY_SCORE_STATUSES = ['draft', 'submitted', 'conflict'] as const;
export type JuryScoreStatus = (typeof JURY_SCORE_STATUSES)[number];

export const JURY_SCORE_STATUS_LABELS: Record<JuryScoreStatus, string> = {
  draft: 'Draft saved',
  submitted: 'Submitted',
  conflict: 'Conflict declared',
};

/** Criterion weights in a round are percentages and must add up to this before it opens. */
export const JURY_WEIGHT_TOTAL = 100;
