import type {
  AccountStatus,
  AnnouncementPriority,
  Capability,
  HelpdeskAudience,
  HelpdeskItemKind,
  LookupKind,
  PublicationStatus,
  RegistrationCategory,
  Role,
  SessionKind,
  SpeakerRole,
} from '@isf/shared';

/** JSON-safe admin views. Admin data is never written to the offline cache. */
export interface AdminUserModel {
  uid: string;
  displayName: string;
  email: string;
  phone: string | null;
  role: Role;
  caps: Capability[];
  accountStatus: AccountStatus;
  memberTeamIds: string[];
  leadTeamIds: string[];
  facultyTeamIds: string[];
}

export interface AuditEntryModel {
  id: string;
  action: string;
  actorUid: string;
  actorRole: string;
  entityType: string;
  entityId: string;
  result: string;
  details: Record<string, string | number | boolean | null>;
  at: string | null;
}

export interface ExportJobModel {
  id: string;
  type: string;
  requestedBy: string;
  rowCount: number;
  truncated: boolean;
  reason: string | null;
  createdAt: string | null;
}

export interface AdminSessionModel {
  id: string;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  timeConfirmed: boolean;
  venueId: string | null;
  venueName: string | null;
  track: string | null;
  isTentative: boolean;
  publicationStatus: PublicationStatus;
  version: number;
  kind: SessionKind | null;
  audienceCategories: RegistrationCategory[];
}

export interface AdminSpeakerModel {
  id: string;
  name: string;
  title: string | null;
  organisation: string | null;
  bio: string;
  userId: string | null;
  publicationStatus: 'draft' | 'published' | 'withdrawn';
  version: number;
}

/** One speaker on one session (Super Admin sees every link, published or not). */
export interface SessionSpeakerLinkModel {
  sessionId: string;
  speakerId: string;
  role: SpeakerRole;
  sortOrder: number;
}

export interface SessionDraftModel {
  id: string;
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  timeConfirmed: boolean;
  venueId: string | null;
  track: string | null;
  isTentative: boolean;
  updatedAt: string | null;
  kind: SessionKind | null;
  audienceCategories: RegistrationCategory[];
}

export interface AdminAnnouncementModel {
  id: string;
  title: string;
  body: string;
  audienceRoles: Role[];
  priority: AnnouncementPriority;
  publicationStatus: PublicationStatus;
  version: number;
  publishedAt: string | null;
}

export interface AnnouncementDraftModel {
  id: string;
  title: string;
  body: string;
  audienceRoles: Role[];
  priority: AnnouncementPriority;
  updatedAt: string | null;
}

export interface AdminVenueModel {
  id: string;
  name: string;
  building: string | null;
  room: string | null;
  address: string | null;
  accessibilityNotes: string | null;
  isConfirmed: boolean;
  published: boolean;
}

/** Fields the AI Help Desk uses on FAQs and on its own items (docs/helpdesk HDP-08 section 2). */
export interface HelpdeskFieldsModel {
  audience: HelpdeskAudience[];
  category: number | null;
  questionVariants: string[];
  timeSensitive: boolean;
  validUntil: string | null;
  ownerRole: string | null;
  sourceRef: string | null;
}

export interface AdminFaqModel extends HelpdeskFieldsModel {
  id: string;
  question: string;
  answer: string;
  order: number;
  published: boolean;
  status: 'draft' | 'published' | 'withdrawn';
}

export interface AdminHelpdeskItemModel extends HelpdeskFieldsModel {
  id: string;
  kind: HelpdeskItemKind;
  intent: string;
  text: string | null;
  requiresLookup: LookupKind | null;
  status: 'draft' | 'published' | 'withdrawn';
  version: number;
  updatedAt: string;
}
