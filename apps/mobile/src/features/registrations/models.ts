import type { CheckInStatus, RegistrationCategory, RegistrationStatus, SourceSystem } from '@isf/shared';

/** JSON-safe registration view used by the app (dates as ISO strings). */
export interface RegistrationModel {
  id: string;
  referenceCode: string;
  fullName: string;
  organisation: string | null;
  category: RegistrationCategory;
  status: RegistrationStatus;
  statusReason: string | null;
  /** When the status last changed (the approval date for an approved registration). */
  statusUpdatedAt: string | null;
  checkInStatus: CheckInStatus;
  checkedInAt: string | null;
  activeAssignmentId: string | null;
  activeVolunteerId: string | null;
  sourceSystem: SourceSystem;
  syncStatus: 'synced' | 'conflict' | 'error';
  ownerUid: string | null;
  version: number;
  createdAt: string | null;
}

export interface ContactModel {
  email: string | null;
  phone: string | null;
  arrival: {
    mode: 'train' | 'bus' | 'flight' | 'car' | 'other' | null;
    expectedAt: string | null;
    pickupRequired: boolean;
    pickupPoint: string | null;
    notes: string | null;
  };
  accessibilityNeeds: string | null;
  accommodationNotes: string | null;
}

export interface HistoryModel {
  id: string;
  from: RegistrationStatus | null;
  to: RegistrationStatus;
  reason: string | null;
  actorRole: string;
  at: string | null;
}
