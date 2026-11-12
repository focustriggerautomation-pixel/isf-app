import { useMemo } from 'react';
import { eventDays, istDateKey } from '@isf/shared';
import { cacheKey, useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import type { EventInfoModel, FaqModel, SessionModel, VenueModel } from '../models';
import { scheduleRepository } from '../repository';

export const useSessions = (): Resource<SessionModel[]> =>
  useCachedLiveQuery({ cacheKey: cacheKey('public', 'sessions'), subscribe: scheduleRepository.subscribeSessions });

export const useVenues = (): Resource<VenueModel[]> =>
  useCachedLiveQuery({ cacheKey: cacheKey('public', 'venues'), subscribe: scheduleRepository.subscribeVenues });

export const useFaqs = (): Resource<FaqModel[]> =>
  useCachedLiveQuery({ cacheKey: cacheKey('public', 'faqs'), subscribe: scheduleRepository.subscribeFaqs });

export const useEventInfo = (): Resource<EventInfoModel> =>
  useCachedLiveQuery({ cacheKey: cacheKey('public', 'eventInfo'), subscribe: scheduleRepository.subscribeEventInfo });

export interface EventDay {
  key: string;
  label: string;
  caption: string;
}

/** The event's days in IST, from its own dates (R-07): pre-event days, then Day 1, Day 2, ... */
export function daysOf(info: EventInfoModel | undefined): EventDay[] {
  if (!info?.startDate || !info.endDate) return [];
  return eventDays({
    scheduleFrom: info.welcomeDinnerDate || info.startDate,
    startDate: info.startDate,
    endDate: info.endDate,
    preEventLabel: info.preEventLabel,
  });
}

export function useEventDays(): EventDay[] {
  const info = useEventInfo();
  return useMemo(() => daysOf(info.data), [info.data]);
}

/** Group sessions by IST calendar day, preserving time order. */
export function groupSessionsByDay(sessions: readonly SessionModel[]): Record<string, SessionModel[]> {
  const out: Record<string, SessionModel[]> = {};
  for (const s of [...sessions].sort((a, b) => a.startAt.localeCompare(b.startAt))) {
    const key = istDateKey(new Date(s.startAt));
    (out[key] ??= []).push(s);
  }
  return out;
}

export function useSessionsByDay(sessions: readonly SessionModel[] | undefined) {
  return useMemo(() => groupSessionsByDay(sessions ?? []), [sessions]);
}
