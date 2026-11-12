import { useMemo } from 'react';
import { useSession } from '@/features/auth';
import { useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { StaffMemberModel, TeamModel } from '../models';
import { teamsRepository } from '../repository';

/** Teams in the caller's scope: led, supervised or joined. */
export function useMyTeams(kind: 'lead' | 'faculty' | 'member'): Resource<TeamModel[]> {
  const { scope } = useSession();
  const ids = kind === 'lead' ? scope.leadTeamIds : kind === 'faculty' ? scope.facultyTeamIds : scope.memberTeamIds;
  const key = ids.join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const subscribe = useMemo(() => teamsRepository.subscribeTeams(ids), [key]);
  return useCachedLiveQuery({ subscribe, deps: [key] });
}

export function useAllTeams(): Resource<TeamModel[]> {
  const subscribe = useMemo(() => teamsRepository.subscribeAllTeams(), []);
  return useCachedLiveQuery({ subscribe });
}

export function useTeam(teamId: string | null): Resource<TeamModel | null> {
  const subscribe = useMemo(() => (teamId ? teamsRepository.subscribeTeam(teamId) : null), [teamId]);
  return useCachedLiveQuery({ subscribe, deps: [teamId] });
}

export function useTeamMembers(teamId: string | null): Resource<StaffMemberModel[]> {
  const subscribe = useMemo(() => (teamId ? teamsRepository.subscribeMembers(teamId) : null), [teamId]);
  return useCachedLiveQuery({ subscribe, deps: [teamId] });
}

export function useStaffByRole(role: string): Resource<StaffMemberModel[]> {
  const subscribe = useMemo(() => teamsRepository.subscribeByRole(role), [role]);
  return useCachedLiveQuery({ subscribe, deps: [role] });
}
