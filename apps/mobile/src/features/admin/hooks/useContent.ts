import { useCachedLiveQuery } from '@/lib/offline';
import type { Resource } from '@/lib/resource';
import { contentRepository as repo } from '../contentRepository';
import type {
  AdminAnnouncementModel,
  AdminFaqModel,
  AdminHelpdeskItemModel,
  AdminSessionModel,
  AdminSpeakerModel,
  AdminVenueModel,
  AnnouncementDraftModel,
  SessionDraftModel,
  SessionSpeakerLinkModel,
} from '../models';

export const useAdminSessions = (): Resource<AdminSessionModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeSessions });
export const useSessionDrafts = (): Resource<SessionDraftModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeSessionDrafts });
export const useAdminAnnouncements = (): Resource<AdminAnnouncementModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeAnnouncements });
export const useAnnouncementDrafts = (): Resource<AnnouncementDraftModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeAnnouncementDrafts });
export const useAdminVenues = (): Resource<AdminVenueModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeVenues });
export const useAdminFaqs = (): Resource<AdminFaqModel[]> => useCachedLiveQuery({ subscribe: repo.subscribeFaqs });
export const useAdminHelpdeskItems = (): Resource<AdminHelpdeskItemModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeHelpdeskItems });
export const useAdminSpeakers = (): Resource<AdminSpeakerModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeSpeakers });
export const useSessionSpeakerLinks = (): Resource<SessionSpeakerLinkModel[]> =>
  useCachedLiveQuery({ subscribe: repo.subscribeSessionSpeakers });
