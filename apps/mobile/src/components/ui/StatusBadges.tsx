import {
  CHECKIN_STATUS_LABELS,
  REGISTRATION_STATUS_LABELS,
  TASK_STATUS_LABELS,
  type CheckInStatus,
  type RegistrationStatus,
  type TaskStatus,
} from '@isf/shared';
import { Badge, type BadgeTone } from './Badge';

const REG_TONE: Record<RegistrationStatus, BadgeTone> = {
  draft: 'neutral',
  submitted: 'info',
  under_review: 'info',
  approved: 'success',
  rejected: 'danger',
  waitlisted: 'warning',
  cancelled: 'neutral',
};

export const RegistrationStatusBadge = ({ status }: { status: RegistrationStatus }) => (
  <Badge label={REGISTRATION_STATUS_LABELS[status].toUpperCase()} tone={REG_TONE[status]} />
);

export const CheckInBadge = ({ status }: { status: CheckInStatus }) => (
  <Badge
    label={CHECKIN_STATUS_LABELS[status].toUpperCase()}
    tone={status === 'checked_in' ? 'success' : status === 'reversed' ? 'warning' : 'neutral'}
  />
);

const TASK_TONE: Record<TaskStatus, BadgeTone> = {
  draft: 'neutral',
  assigned: 'info',
  accepted: 'info',
  in_progress: 'brand',
  blocked: 'danger',
  submitted: 'warning',
  completed: 'success',
  cancelled: 'neutral',
};

export const TaskStatusBadge = ({ status }: { status: TaskStatus }) => (
  <Badge label={TASK_STATUS_LABELS[status].toUpperCase()} tone={TASK_TONE[status]} />
);
