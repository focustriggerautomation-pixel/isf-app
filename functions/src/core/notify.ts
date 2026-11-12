import type { NotificationType } from '@isf/shared';
import { db, type Sql } from './db';

/**
 * Push copy is deliberately generic (§11.4): no names, reasons or personal
 * data. The app reads the details from its inbox after it opens.
 */
export const NOTIFICATION_COPY: Record<NotificationType, { title: string; body: string }> = {
  registration_status: {
    title: 'Registration update',
    body: 'Your registration status changed. Open the app for details.',
  },
  assignment_changed: { title: 'Volunteer assignment updated', body: 'Open the app to see your assignment.' },
  schedule_changed: { title: 'Schedule updated', body: 'The event schedule changed. Open the app to see the latest.' },
  announcement: { title: 'New announcement', body: 'Open the app to read it.' },
  assistance_update: { title: 'Help request update', body: 'There is an update on a help request.' },
  task_assigned: { title: 'New task', body: 'You have a new task. Open the app for details.' },
  task_changed: { title: 'Task updated', body: 'A task you follow was updated.' },
  task_review_requested: { title: 'Review requested', body: 'A task is waiting for your review.' },
  task_review_result: { title: 'Task reviewed', body: 'Your submitted task was reviewed.' },
  task_blocked: { title: 'Task blocked', body: 'A task in your scope is blocked.' },
  task_overdue: { title: 'Overdue task', body: 'A task in your scope is overdue.' },
  shift_assigned: { title: 'Shift scheduled', body: 'You have a new or changed shift. Open the app for details.' },
  shift_reminder: { title: 'Shift reminder', body: 'Your shift starts soon.' },
  supervision_assigned: { title: 'New supervision assignment', body: 'You have been assigned to supervise work.' },
  escalation: { title: 'Escalation', body: 'An issue has been escalated to you.' },
  integration_failed: { title: 'Import needs attention', body: 'A registration import reported errors.' },
  registration_exception: { title: 'Registration needs review', body: 'A registration needs attention in the app.' },
  security_change: { title: 'Account change', body: 'A security-sensitive change was made.' },
  jury_assigned: { title: 'Jury panel', body: 'You have been added to a jury panel. Open the app to start scoring.' },
  jury_round_opened: { title: 'Scoring is open', body: 'A jury round is open for scoring. Open the app to begin.' },
  jury_score_reopened: { title: 'Evaluation reopened', body: 'The organisers reopened one of your evaluations.' },
};

interface NotificationRequest {
  recipientUids: readonly (string | null | undefined)[];
  type: NotificationType;
  entityType?: string | null;
  entityId?: string | null;
}

const INSERT = `insert into public.notification_outbox (recipient_uids, type, title, body, entity_type, entity_id)
  values ($1::uuid[], $2, $3, $4, $5, $6)`;

const params = (recipients: string[], req: Omit<NotificationRequest, 'recipientUids'>) => [
  recipients,
  req.type,
  NOTIFICATION_COPY[req.type].title,
  NOTIFICATION_COPY[req.type].body,
  req.entityType ?? null,
  req.entityId ?? null,
];

/**
 * Queue a notification in the same transaction as the change it reports. The
 * outbox trigger copies it into each recipient's inbox in that transaction.
 */
export async function enqueueNotification(tx: Sql, req: NotificationRequest): Promise<void> {
  const recipients = [...new Set(req.recipientUids.filter((u): u is string => !!u))];
  if (recipients.length === 0) return;
  await tx.query(INSERT, params(recipients, req));
}

const SUPER_ADMINS = `select id from public.profiles where role = 'super_admin' and account_status = 'active'`;

/** Active Super Admins, for management alerts (§11.4). */
export async function readSuperAdmins(tx: Sql, exceptUid?: string): Promise<string[]> {
  const rows = await tx.query<{ id: string }>(SUPER_ADMINS);
  return rows.map((r) => r.id).filter((uid) => uid !== exceptUid);
}

/** Management alert outside a transaction (after an import run). */
export async function notifySuperAdmins(req: Omit<NotificationRequest, 'recipientUids'>): Promise<void> {
  const admins = await readSuperAdmins(db());
  if (admins.length === 0) return;
  await db().query(INSERT, params(admins, req));
}
