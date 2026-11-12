import {
  canManageShifts,
  canRecordAttendanceFor,
  FUNCTION_NAMES,
  recordAttendanceInput,
  upsertShiftInput,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { failedPrecondition, notFound } from '../core/errors';
import { runOnce } from '../core/idempotency';
import { enqueueNotification } from '../core/notify';
import { readAssignees } from './common';

/** Create or update a shift (Super Admin, or the lead of the team). */
export const upsertShift = callable(FUNCTION_NAMES.upsertShift, upsertShiftInput, async ({ actor, data }) => {
  if (!canManageShifts(actor, data.teamId)) throw notFound('Team not found.');
  return db().transaction(async (tx) => {
    let previous: string[] = [];
    if (data.shiftId) {
      const existing = isUuid(data.shiftId)
        ? await one<{ team_id: string; assignee_ids: string[] }>(
            tx,
            `select team_id, assignee_ids from public.shifts where id = $1::uuid for update`,
            [data.shiftId],
          )
        : null;
      if (!existing) throw notFound('Shift not found.');
      if (existing.team_id !== data.teamId) throw failedPrecondition('A shift cannot move between teams.');
      previous = existing.assignee_ids;
    }
    const assigneeIds = [...new Set(data.assigneeIds)];
    await readAssignees(
      tx,
      data.teamId,
      assigneeIds.filter((u) => !previous.includes(u)),
    );
    const fields = [
      data.title,
      data.venueId ?? null,
      data.locationText ?? null,
      data.startAt,
      data.endAt,
      assigneeIds,
      data.status,
      data.notes ?? null,
    ];
    const saved = data.shiftId
      ? await one<{ id: string }>(
          tx,
          `update public.shifts set title = $2, venue_id = $3, location_text = $4, start_at = $5::timestamptz,
             end_at = $6::timestamptz, assignee_ids = $7::uuid[], status = $8, notes = $9, reminder_sent_at = null,
             updated_at = now()
           where id = $1::uuid returning id`,
          [data.shiftId, ...fields],
        )
      : await one<{ id: string }>(
          tx,
          `insert into public.shifts (title, venue_id, location_text, start_at, end_at, assignee_ids, status, notes,
             team_id, created_by)
           values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6::uuid[], $7, $8, $9, $10) returning id`,
          [...fields, data.teamId, actor.uid],
        );
    const shiftId = saved!.id;
    await auditInTransaction(tx, {
      actor,
      action: data.shiftId ? 'shift.updated' : 'shift.created',
      entityType: 'shift',
      entityId: shiftId,
      details: { teamId: data.teamId, assignees: assigneeIds.length, status: data.status },
    });
    await enqueueNotification(tx, {
      recipientUids: [...assigneeIds, ...previous],
      type: 'shift_assigned',
      entityType: 'shift',
      entityId: shiftId,
    });
    return { shiftId };
  });
});

/** Check-in opens this long before a shift starts. */
const EARLY_CHECKIN_MS = 60 * 60_000;

/**
 * Shift attendance (§5.2 "attendance records track check-in/out and
 * recorder"). Volunteers record their own (queueable offline, server time is
 * authoritative and the device time is kept for reference); leads, faculty
 * and admins record for their team, including absences.
 */
export const recordAttendance = callable(
  FUNCTION_NAMES.recordAttendance,
  recordAttendanceInput,
  async ({ actor, data }) => {
    const targetUid = data.userId ?? actor.uid;
    if (!isUuid(data.shiftId) || !isUuid(targetUid)) throw notFound('Shift not found.');
    return runOnce(actor.uid, FUNCTION_NAMES.recordAttendance, data.operationId, async (tx) => {
      const shift = await one<{
        team_id: string;
        assignee_ids: string[];
        status: string;
        start_at: Date;
        end_at: Date;
        now: Date;
      }>(
        tx,
        `select team_id, assignee_ids, status, start_at, end_at, now() as now from public.shifts where id = $1::uuid`,
        [data.shiftId],
      );
      if (!shift) throw notFound('Shift not found.');
      const teamId = shift.team_id;
      const self = targetUid === actor.uid;
      if (!canRecordAttendanceFor(actor, teamId, targetUid)) throw notFound('Shift not found.');
      if (!shift.assignee_ids.includes(targetUid))
        throw failedPrecondition('This person is not assigned to the shift.');
      if (shift.status === 'cancelled') throw failedPrecondition('This shift was cancelled.');
      if (self && data.action === 'mark_absent') throw failedPrecondition('Ask your team lead to record an absence.');

      const current = await one<{ status: string }>(
        tx,
        `select status from public.attendance where shift_id = $1::uuid and user_id = $2::uuid for update`,
        [data.shiftId, targetUid],
      );
      const now = new Date(shift.now).getTime();
      const start = new Date(shift.start_at).getTime();
      const end = new Date(shift.end_at).getTime();
      const status = current?.status;

      if (data.action === 'check_in') {
        if (status === 'checked_in' || status === 'checked_out') return { ok: true as const, status };
        if (self && (now < start - EARLY_CHECKIN_MS || now > end)) {
          throw failedPrecondition('Check-in opens one hour before the shift starts and closes when it ends.');
        }
      }
      if (data.action === 'check_out' && status !== 'checked_in') {
        throw failedPrecondition('Check in before checking out.');
      }
      const next = data.action === 'check_in' ? 'checked_in' : data.action === 'check_out' ? 'checked_out' : 'absent';
      await tx.query(
        `insert into public.attendance (shift_id, user_id, team_id, status, check_in_at, check_out_at, recorded_by, method,
         operation_id, client_recorded_at)
       values ($1::uuid, $2::uuid, $3, $4, case when $4 = 'checked_in' then now() end,
         case when $4 = 'checked_out' then now() end, $5, $6, $7, $8::timestamptz)
       on conflict (shift_id, user_id) do update set
         status = excluded.status,
         check_in_at = coalesce(excluded.check_in_at, attendance.check_in_at),
         check_out_at = coalesce(excluded.check_out_at, attendance.check_out_at),
         recorded_by = excluded.recorded_by, method = excluded.method, operation_id = excluded.operation_id,
         client_recorded_at = excluded.client_recorded_at, updated_at = now()`,
        [
          data.shiftId,
          targetUid,
          teamId,
          next,
          actor.uid,
          self ? 'self' : 'staff',
          data.operationId,
          data.clientRecordedAt ?? null,
        ],
      );
      if (!self) {
        await auditInTransaction(tx, {
          actor,
          action: 'attendance.recorded',
          entityType: 'shift',
          entityId: data.shiftId,
          details: { userId: targetUid, status: next },
        });
      }
      return { ok: true as const, status: next };
    });
  },
);
