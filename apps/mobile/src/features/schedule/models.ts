import type { RegistrationCategory, SessionKind, SpeakerRole } from '@isf/shared';

/** A published speaker on a session, in programme order. */
export interface SessionSpeakerModel {
  id: string;
  name: string;
  title: string | null;
  organisation: string | null;
  role: SpeakerRole;
  /** The signed-in person is this speaker (Schedule shows "Your session"). */
  isMe: boolean;
}

/** App models for public event content: JSON-safe so they can be cached offline. */
export interface SessionModel {
  id: string;
  title: string;
  description: string;
  /** ISO-8601 UTC */
  startAt: string;
  endAt: string;
  timeConfirmed: boolean;
  venueId: string | null;
  venueName: string | null;
  track: string | null;
  isTentative: boolean;
  version: number;
  updatedAt: string | null;
  kind: SessionKind | null;
  /** Recommended for these registration categories; empty means everyone. */
  audienceCategories: RegistrationCategory[];
  speakers: SessionSpeakerModel[];
}

export interface VenueModel {
  id: string;
  name: string;
  building: string | null;
  room: string | null;
  address: string | null;
  coordinates: { lat: number; lng: number } | null;
  accessibilityNotes: string | null;
  isConfirmed: boolean;
}

export interface FaqModel {
  id: string;
  question: string;
  answer: string;
  order: number;
}

export interface HelpdeskContactModel {
  label: string;
  phone: string | null;
  email: string | null;
  hours: string | null;
}

export interface EventInfoModel {
  /** The event id (R-07): the current event, or for Super Admin the event they are editing. */
  id: string | null;
  name: string;
  organiser: string;
  host: string;
  startDate: string;
  endDate: string;
  welcomeDinnerDate: string;
  /** Caption for days before the start date (for example "Welcome dinner"). */
  preEventLabel: string | null;
  /** Edition name and motto for the hero (per event, R-07). */
  edition: string | null;
  tagline: string | null;
  summary: string;
  travelInfo: string | null;
  accommodationInfo: string | null;
  helpdeskContacts: HelpdeskContactModel[];
  /** Urgent-safety route and emergency guidance (English) for the AI Help Desk. */
  safetyRoute: string | null;
  emergencyGuidance: string | null;
}
