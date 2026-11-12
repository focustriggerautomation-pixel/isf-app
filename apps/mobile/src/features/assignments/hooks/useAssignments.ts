import { useMemo } from 'react';
import { useSession } from '@/features/auth';
import { cacheKey, useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { AssignmentModel, StaffOption } from '../models';
import { assignmentsRepository as repo } from '../repository';

export function useMyVolunteer(): Resource<AssignmentModel[]> {
  const { uid } = useSession();
  const subscribe = useMemo(() => repo.subscribeMyVolunteer(uid), [uid]);
  return useCachedLiveQuery({ cacheKey: cacheKey(uid, 'myVolunteer'), subscribe, deps: [uid] });
}

export function useMyVisitors(): Resource<AssignmentModel[]> {
  const { uid } = useSession();
  const subscribe = useMemo(() => repo.subscribeMyVisitors(uid), [uid]);
  return useCachedLiveQuery({ cacheKey: cacheKey(uid, 'myVisitors'), subscribe, deps: [uid] });
}

export function useRegistrationAssignments(registrationId: string | null): Resource<AssignmentModel[]> {
  const subscribe = useMemo(
    () => (registrationId ? repo.subscribeForRegistration(registrationId) : null),
    [registrationId],
  );
  return useCachedLiveQuery({ subscribe, deps: [registrationId] });
}

export function useHosts(): Resource<StaffOption[]> {
  const subscribe = useMemo(() => repo.subscribeHosts(), []);
  return useCachedLiveQuery({ subscribe });
}
