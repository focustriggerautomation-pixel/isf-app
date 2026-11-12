import { z } from 'zod';
import { docId, reason, requiredText } from './common';

/** Create a round (no `roundId`) or rename / re-describe one. */
export const upsertJuryRoundInput = z.object({
  roundId: docId.optional(),
  name: requiredText(3, 80, 'Round name'),
  description: z.string().trim().max(1000).default(''),
});
export type UpsertJuryRoundInput = z.infer<typeof upsertJuryRoundInput>;

/** Open a round for scoring, close it, or move it back to set-up while nobody has scored. */
export const setJuryRoundStatusInput = z.object({
  roundId: docId,
  status: z.enum(['draft', 'open', 'closed']),
});
export type SetJuryRoundStatusInput = z.infer<typeof setJuryRoundStatusInput>;

/** The full list of jurors for a round (replaces the previous panel). */
export const setJuryPanelInput = z.object({
  roundId: docId,
  jurorIds: z.array(docId).max(50),
});
export type SetJuryPanelInput = z.infer<typeof setJuryPanelInput>;

export const upsertJuryCriterionInput = z.object({
  roundId: docId,
  criterionId: docId.optional(),
  name: requiredText(2, 60, 'Criterion'),
  description: z.string().trim().max(300).default(''),
  maxScore: z.number().int().min(1, 'Maximum mark must be at least 1').max(100, 'Maximum mark is 100').default(10),
  weight: z.number().int().min(1, 'Weight must be at least 1%').max(100, 'Weight is at most 100%'),
  sortOrder: z.number().int().min(0).max(999).default(0),
});
export type UpsertJuryCriterionInput = z.infer<typeof upsertJuryCriterionInput>;

export const deleteJuryCriterionInput = z.object({ criterionId: docId });

export const upsertJuryEntryInput = z.object({
  roundId: docId,
  entryId: docId.optional(),
  name: requiredText(2, 120, 'Startup name'),
  teamNames: z.string().trim().max(300).default(''),
  sector: z.string().trim().max(80).default(''),
  summary: z.string().trim().max(1000).default(''),
  pitchOrder: z.number().int().min(1).max(999).nullable().optional(),
});
export type UpsertJuryEntryInput = z.infer<typeof upsertJuryEntryInput>;

export const deleteJuryEntryInput = z.object({ entryId: docId });

/** Add approved startup-founder registrations as entries, grouped by organisation. */
export const importJuryEntriesInput = z.object({
  roundId: docId,
  registrationIds: z.array(docId).min(1, 'Choose at least one registration').max(200),
});
export type ImportJuryEntriesInput = z.infer<typeof importJuryEntriesInput>;

/** A juror's marks for one entry: criterion id → whole-number mark. */
export const saveJuryScoreInput = z.object({
  entryId: docId,
  marks: z.record(docId, z.number().int().min(0, 'Marks cannot be negative').max(100)),
  comment: z.string().trim().max(2000).default(''),
  /** Final submission (every criterion marked); otherwise saved as a draft. */
  submit: z.boolean().default(false),
  expectedVersion: z.number().int().positive().optional(),
});
export type SaveJuryScoreInput = z.infer<typeof saveJuryScoreInput>;

export const declareJuryConflictInput = z.object({
  entryId: docId,
  reason: requiredText(3, 300, 'Reason'),
});
export type DeclareJuryConflictInput = z.infer<typeof declareJuryConflictInput>;

/** Super Admin returns a submitted (or conflict) evaluation to the juror for changes. */
export const reopenJuryScoreInput = z.object({
  scoreId: docId,
  reason,
});
export type ReopenJuryScoreInput = z.infer<typeof reopenJuryScoreInput>;

export const exportJuryResultsInput = z.object({ roundId: docId });
export type ExportJuryResultsInput = z.infer<typeof exportJuryResultsInput>;
