import type { TaskPriority, TaskStatus } from '@isf/shared';

export interface TaskModel {
  id: string;
  title: string;
  description: string;
  teamId: string;
  locationText: string | null;
  priority: TaskPriority;
  status: TaskStatus;
  requiresAcknowledgement: boolean;
  requiresReview: boolean;
  startAt: string | null;
  dueAt: string | null;
  responsibleFacultyId: string | null;
  responsibleFacultyName: string | null;
  assigneeIds: string[];
  blockedReason: string | null;
  reviewNote: string | null;
  submissionNote: string | null;
  evidencePaths: string[];
  version: number;
  updatedAt: string | null;
}

export interface TaskHistoryModel {
  id: string;
  action: string;
  previousStatus: TaskStatus | null;
  newStatus: TaskStatus | null;
  actorUid: string;
  actorRole: string;
  comment: string | null;
  at: string | null;
}

export type TaskScope = { kind: 'mine' } | { kind: 'team'; teamId: string } | { kind: 'coordinated' } | { kind: 'all' };

export const isOverdue = (t: Pick<TaskModel, 'dueAt' | 'status'>, now = Date.now()): boolean =>
  !!t.dueAt && Date.parse(t.dueAt) < now && !['completed', 'cancelled', 'draft', 'submitted'].includes(t.status);
