import { z } from 'zod';
import {
  ASSISTANCE_CHANNELS,
  ASSISTANCE_SOURCES,
  ASSISTANCE_CATEGORIES,
  ASSISTANCE_KINDS,
  ASSISTANCE_PRIORITIES,
  TASK_PRIORITIES,
  TEAM_IDS,
} from '../constants';
import { docId, isoInstant, operationId, optionalText, reason, requiredText } from './common';

export const TASK_ACTIONS = [
  'publish',
  'acknowledge',
  'start',
  'block',
  'unblock',
  'submit',
  'complete',
  'cancel',
] as const;
export type TaskAction = (typeof TASK_ACTIONS)[number];

export const REVIEW_DECISIONS = ['approve', 'request_changes'] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

const taskFields = {
  title: requiredText(3, 120, 'Title'),
  description: z.string().trim().max(2000).default(''),
  venueId: docId.nullable().optional(),
  locationText: optionalText(160),
  priority: z.enum(TASK_PRIORITIES).default('medium'),
  requiresAcknowledgement: z.boolean().default(false),
  requiresReview: z.boolean().default(true),
  startAt: isoInstant.nullable().optional(),
  dueAt: isoInstant.nullable().optional(),
};

const dueAfterStart = (v: { startAt?: string | null; dueAt?: string | null }) =>
  !v.startAt || !v.dueAt || Date.parse(v.dueAt) > Date.parse(v.startAt);

export const createTaskInput = z
  .object({
    operationId,
    teamId: z.enum(TEAM_IDS),
    ...taskFields,
    responsibleFacultyId: docId.nullable().optional(),
    assigneeIds: z.array(docId).max(20).default([]),
    /** Move straight from draft to assigned (needs assignees and a coordinator). */
    publish: z.boolean().default(false),
  })
  .refine(dueAfterStart, { message: 'Due time must be after start time', path: ['dueAt'] });
export type CreateTaskInput = z.infer<typeof createTaskInput>;

export const updateTaskInput = z.object({
  taskId: docId,
  expectedVersion: z.number().int().nonnegative().optional(),
  fields: z
    .object({
      title: taskFields.title,
      description: z.string().trim().max(2000),
      venueId: docId.nullable(),
      locationText: z.string().trim().max(160).nullable(),
      priority: z.enum(TASK_PRIORITIES),
      requiresAcknowledgement: z.boolean(),
      requiresReview: z.boolean(),
      startAt: isoInstant.nullable(),
      dueAt: isoInstant.nullable(),
    })
    .partial()
    .refine((f) => Object.keys(f).length > 0, { message: 'Nothing to update' }),
});
export type UpdateTaskInput = z.infer<typeof updateTaskInput>;

export const assignTaskInput = z.object({
  taskId: docId,
  volunteerUserIds: z.array(docId).max(20),
  reason: optionalText(500),
});
export type AssignTaskInput = z.infer<typeof assignTaskInput>;

export const transitionTaskInput = z.object({
  taskId: docId,
  action: z.enum(TASK_ACTIONS),
  comment: optionalText(1000),
  evidencePaths: z
    .array(
      z
        .string()
        .regex(
          /^taskEvidence\/[A-Za-z0-9_-]{1,64}\/[A-Za-z0-9_-]{1,128}\/[A-Za-z0-9._-]{1,64}$/,
          'Invalid evidence file',
        ),
    )
    .max(5)
    .optional(),
  operationId,
  /** Optimistic concurrency: the status the client saw. */
  expectedStatus: z.string().optional(),
});

export const approveTaskInput = z.object({
  taskId: docId,
  decision: z.enum(REVIEW_DECISIONS),
  comment: optionalText(1000),
});
export type ApproveTaskInput = z.infer<typeof approveTaskInput>;

export const addTaskNoteInput = z.object({
  taskId: docId,
  note: requiredText(1, 1000, 'Note'),
  operationId,
});

export const reassignCoordinatorInput = z.object({
  scopeType: z.enum(['team', 'task']),
  scopeId: docId,
  facultyUserId: docId,
  reason,
});
export type ReassignCoordinatorInput = z.infer<typeof reassignCoordinatorInput>;

export const updateTeamInput = z.object({
  teamId: z.enum(TEAM_IDS),
  name: requiredText(3, 80, 'Name').optional(),
  description: z.string().trim().max(500).optional(),
  status: z.enum(['active', 'inactive']).optional(),
  settings: z.object({ leadsCanApproveTasks: z.boolean() }).partial().optional(),
});
export type UpdateTeamInput = z.infer<typeof updateTeamInput>;

export const setTeamMembershipInput = z.object({
  teamId: z.enum(TEAM_IDS),
  userId: docId,
  membershipRole: z.enum(['member', 'lead']),
  action: z.enum(['add', 'remove']),
  reason: optionalText(500),
});
export type SetTeamMembershipInput = z.infer<typeof setTeamMembershipInput>;

/** Super Admin: create the teams and fill them from the organisers' list (columns team, email, name, position). */
export const importTeamsCsvInput = z.object({
  csv: z.string().min(1, 'The file is empty').max(1_000_000, 'CSV is larger than 1 MB; split it into several files'),
});
export type ImportTeamsCsvInput = z.infer<typeof importTeamsCsvInput>;

export const upsertShiftInput = z
  .object({
    shiftId: docId.optional(),
    teamId: z.enum(TEAM_IDS),
    title: requiredText(3, 120, 'Title'),
    venueId: docId.nullable().optional(),
    locationText: optionalText(160),
    startAt: isoInstant,
    endAt: isoInstant,
    assigneeIds: z.array(docId).max(50).default([]),
    notes: optionalText(1000),
    status: z.enum(['scheduled', 'cancelled']).default('scheduled'),
  })
  .refine((v) => Date.parse(v.endAt) > Date.parse(v.startAt), {
    message: 'Shift must end after it starts',
    path: ['endAt'],
  });
export type UpsertShiftInput = z.infer<typeof upsertShiftInput>;

export const recordAttendanceInput = z.object({
  shiftId: docId,
  /** Omit to record your own attendance. */
  userId: docId.optional(),
  action: z.enum(['check_in', 'check_out', 'mark_absent']),
  operationId,
  clientRecordedAt: isoInstant.optional(),
});

export const createAssistanceRequestInput = z.object({
  operationId,
  kind: z.enum(ASSISTANCE_KINDS).default('assistance'),
  category: z.enum(ASSISTANCE_CATEGORIES).default('general'),
  description: requiredText(5, 1000, 'Description'),
  priority: z.enum(ASSISTANCE_PRIORITIES).default('normal'),
  /** Staff may raise an incident against a team other than their own. */
  teamId: z.enum(TEAM_IDS).optional(),
  /** Where the request came from (R-05): the app's own Help tab or the AI Help Desk, and on which channel. */
  source: z.enum(ASSISTANCE_SOURCES).default('app'),
  channel: z.enum(ASSISTANCE_CHANNELS).default('app'),
});
/** What a caller sends; `source` and `channel` default to the app. */
export type CreateAssistanceRequestInput = z.input<typeof createAssistanceRequestInput>;

export const ASSISTANCE_ACTIONS = ['acknowledge', 'start', 'escalate', 'resolve', 'cancel', 'comment'] as const;
export type AssistanceAction = (typeof ASSISTANCE_ACTIONS)[number];

export const updateAssistanceRequestInput = z
  .object({
    requestId: docId,
    action: z.enum(ASSISTANCE_ACTIONS),
    note: optionalText(1000),
    escalateToFacultyId: docId.optional(),
  })
  .refine((v) => (v.action === 'escalate' || v.action === 'resolve' || v.action === 'comment' ? !!v.note : true), {
    message: 'Please add a note',
    path: ['note'],
  });
export type UpdateAssistanceRequestInput = z.infer<typeof updateAssistanceRequestInput>;
