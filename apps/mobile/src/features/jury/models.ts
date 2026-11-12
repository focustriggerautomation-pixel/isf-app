import type { JuryRoundStatus, JuryScoreStatus } from '@isf/shared';

export interface JuryRoundModel {
  id: string;
  name: string;
  description: string;
  status: JuryRoundStatus;
  jurorIds: string[];
  openedAt: string | null;
  closedAt: string | null;
}

export interface JuryCriterionModel {
  id: string;
  roundId: string;
  name: string;
  description: string;
  maxScore: number;
  weight: number;
  sortOrder: number;
}

export interface JuryEntryModel {
  id: string;
  roundId: string;
  name: string;
  teamNames: string;
  sector: string;
  summary: string;
  pitchOrder: number | null;
  registrationIds: string[];
}

export interface JuryScoreModel {
  id: string;
  roundId: string;
  entryId: string;
  jurorId: string;
  marks: Record<string, number>;
  comment: string;
  status: JuryScoreStatus;
  conflictReason: string | null;
  submittedAt: string | null;
  updatedAt: string | null;
  version: number;
}

/** Everything a round's screens need, loaded together. */
export interface JuryRoundBundle {
  round: JuryRoundModel;
  criteria: JuryCriterionModel[];
  entries: JuryEntryModel[];
  /** A juror sees only their own scores (RLS); a Super Admin sees all. */
  scores: JuryScoreModel[];
}

/** A juror's view of one startup's evaluation. */
export type JurorEntryState = 'not_started' | JuryScoreStatus;

export interface JurorModel {
  uid: string;
  displayName: string;
  email: string;
  active: boolean;
}

export interface ImportCandidateModel {
  id: string;
  fullName: string;
  organisation: string | null;
  category: string;
  referenceCode: string;
}
