import { useMemo } from 'react';
import { FUNCTION_NAMES } from '@isf/shared';
import { useSession } from '@/features/auth';
import { newOperationId } from '@/lib/ids';
import { cacheKey, useCachedLiveQuery, useWriteQueue } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { AttendanceModel, ShiftModel } from '../models';
import { shiftsRepository } from '../repository';

/** The user's own shifts — cached for offline use (§12.1). */
export function useMyShifts(): Resource<ShiftModel[]> {
  const { uid } = useSession();
  const subscribe = useMemo(() => shiftsRepository.subscribeMine(uid), [uid]);
  return useCachedLiveQuery({ cacheKey: cacheKey(uid, 'shifts'), subscribe, deps: [uid] });
}

export function useMyAttendance(): Resource<AttendanceModel[]> {
  const { uid } = useSession();
  const subscribe = useMemo(() => shiftsRepository.subscribeMyAttendance(uid), [uid]);
  return useCachedLiveQuery({ cacheKey: cacheKey(uid, 'attendance'), subscribe, deps: [uid] });
}

export function useTeamShifts(teamId: string | null): Resource<ShiftModel[]> {
  const subscribe = useMemo(() => (teamId ? shiftsRepository.subscribeTeam(teamId) : null), [teamId]);
  return useCachedLiveQuery({ subscribe, deps: [teamId] });
}

export function useTeamAttendance(teamId: string | null): Resource<AttendanceModel[]> {
  const subscribe = useMemo(() => (teamId ? shiftsRepository.subscribeTeamAttendance(teamId) : null), [teamId]);
  return useCachedLiveQuery({ subscribe, deps: [teamId] });
}

/** Clock in/out (self: queueable offline) or record for a team member (online). */
export function useRecordAttendance() {
  const queue = useWriteQueue();
  return (shift: Pick<ShiftModel, 'id' | 'title'>, action: 'check_in' | 'check_out' | 'mark_absent', userId?: string) =>
    queue.submit(
      FUNCTION_NAMES.recordAttendance,
      { shiftId: shift.id, action, userId, operationId: newOperationId(), clientRecordedAt: new Date().toISOString() },
      `${action === 'check_in' ? 'Check in' : action === 'check_out' ? 'Check out' : 'Absent'}: ${shift.title}`,
    );
}
