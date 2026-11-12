import { useMemo } from 'react';
import type { Role } from '@isf/shared';
import { cacheKey, useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { AnnouncementModel } from '../models';
import { announcementsRepository } from '../repository';

export function useAnnouncements(role: Role): Resource<AnnouncementModel[]> {
  const subscribe = useMemo(() => announcementsRepository.subscribeForRole(role), [role]);
  return useCachedLiveQuery({ cacheKey: cacheKey('public', `announcements.${role}`), subscribe, deps: [role] });
}
