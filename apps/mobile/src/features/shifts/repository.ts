/** Shifts and attendance (§5.2). Changes go through the `api` Edge Function; self check-in is queueable. */
import { FUNCTION_NAMES, type UpsertShiftInput } from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrapRows, watchTable } from '@/lib/supabase';
import type { AttendanceModel, ShiftModel } from './models';

function mapShift(v: Row): ShiftModel {
  return {
    id: String(v.id),
    teamId: String(v.team_id),
    title: String(v.title ?? ''),
    locationText: (v.location_text as string | null) ?? null,
    startAt: iso(v.start_at) ?? new Date(0).toISOString(),
    endAt: iso(v.end_at) ?? new Date(0).toISOString(),
    assigneeIds: strings(v.assignee_ids),
    status: v.status === 'cancelled' ? 'cancelled' : 'scheduled',
    notes: (v.notes as string | null) ?? null,
  };
}

function mapAttendance(v: Row): AttendanceModel {
  return {
    id: `${String(v.shift_id)}_${String(v.user_id)}`,
    shiftId: String(v.shift_id),
    userId: String(v.user_id),
    status: v.status as AttendanceModel['status'],
    checkInAt: iso(v.check_in_at),
    checkOutAt: iso(v.check_out_at),
    method: v.method === 'staff' ? 'staff' : 'self',
  };
}

const shifts = (column: 'assignee_ids' | 'team_id', value: string): Subscribe<ShiftModel[]> => {
  return (onNext, onError) =>
    watchTable(
      // Realtime cannot filter on array membership; RLS limits the events anyway.
      [{ table: 'shifts', ...(column === 'team_id' ? { filter: `team_id=eq.${value}` } : {}) }],
      async () => {
        const q = getSupabase().from('shifts').select('*');
        const filtered = column === 'team_id' ? q.eq('team_id', value) : q.contains('assignee_ids', [value]);
        return unwrapRows(await filtered.order('start_at')).map(mapShift);
      },
      onNext,
      onError,
    );
};

const attendance = (column: 'user_id' | 'team_id', value: string): Subscribe<AttendanceModel[]> => {
  return (onNext, onError) =>
    watchTable(
      [{ table: 'attendance', filter: `${column}=eq.${value}` }],
      async () => unwrapRows(await getSupabase().from('attendance').select('*').eq(column, value)).map(mapAttendance),
      onNext,
      onError,
    );
};

export const shiftsRepository = {
  subscribeMine: (uid: string) => shifts('assignee_ids', uid),
  subscribeTeam: (teamId: string) => shifts('team_id', teamId),
  subscribeMyAttendance: (uid: string) => attendance('user_id', uid),
  subscribeTeamAttendance: (teamId: string) => attendance('team_id', teamId),
  upsert: (input: UpsertShiftInput) =>
    callFunction<UpsertShiftInput, { shiftId: string }>(FUNCTION_NAMES.upsertShift, input),
};
