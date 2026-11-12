/**
 * Jury evaluation data. Reads are limited by row-level security (a juror sees
 * the rounds they judge and only their own scores); every change goes through
 * the `api` Edge Function.
 */
import {
  FUNCTION_NAMES,
  JURY_ROUND_STATUSES,
  JURY_SCORE_STATUSES,
  type DeclareJuryConflictInput,
  type ExportReportResponse,
  type ImportJuryEntriesInput,
  type JuryRoundStatus,
  type JuryScoreStatus,
  type ReopenJuryScoreInput,
  type SaveJuryScoreInput,
  type SetJuryPanelInput,
  type SetJuryRoundStatusInput,
  type UpsertJuryCriterionInput,
  type UpsertJuryEntryInput,
  type UpsertJuryRoundInput,
} from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso, str, strings, type Row } from '@/lib/rows';
import { callFunction, getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';
import type {
  ImportCandidateModel,
  JurorModel,
  JuryCriterionModel,
  JuryEntryModel,
  JuryRoundBundle,
  JuryRoundModel,
  JuryScoreModel,
} from './models';

const oneOf = <T extends string>(values: readonly T[], v: unknown, fallback: T): T =>
  (values as readonly unknown[]).includes(v) ? (v as T) : fallback;

function mapRound(d: Row): JuryRoundModel {
  return {
    id: String(d.id),
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    status: oneOf<JuryRoundStatus>(JURY_ROUND_STATUSES, d.status, 'draft'),
    jurorIds: strings(d.juror_ids),
    openedAt: iso(d.opened_at),
    closedAt: iso(d.closed_at),
  };
}

function mapCriterion(d: Row): JuryCriterionModel {
  return {
    id: String(d.id),
    roundId: String(d.round_id),
    name: String(d.name ?? ''),
    description: String(d.description ?? ''),
    maxScore: Number(d.max_score ?? 10),
    weight: Number(d.weight ?? 0),
    sortOrder: Number(d.sort_order ?? 0),
  };
}

function mapEntry(d: Row): JuryEntryModel {
  return {
    id: String(d.id),
    roundId: String(d.round_id),
    name: String(d.name ?? ''),
    teamNames: String(d.team_names ?? ''),
    sector: String(d.sector ?? ''),
    summary: String(d.summary ?? ''),
    pitchOrder: typeof d.pitch_order === 'number' ? d.pitch_order : null,
    registrationIds: strings(d.registration_ids),
  };
}

function mapScore(d: Row): JuryScoreModel {
  const marks: Record<string, number> = {};
  if (d.marks && typeof d.marks === 'object') {
    for (const [k, v] of Object.entries(d.marks as Record<string, unknown>)) {
      if (typeof v === 'number') marks[k] = v;
    }
  }
  return {
    id: String(d.id),
    roundId: String(d.round_id),
    entryId: String(d.entry_id),
    jurorId: String(d.juror_id),
    marks,
    comment: String(d.comment ?? ''),
    status: oneOf<JuryScoreStatus>(JURY_SCORE_STATUSES, d.status, 'draft'),
    conflictReason: str(d.conflict_reason),
    submittedAt: iso(d.submitted_at),
    updatedAt: iso(d.updated_at),
    version: Number(d.version ?? 1),
  };
}

/** Startups in pitch order, then by name. */
const byPitchOrder = (a: JuryEntryModel, b: JuryEntryModel) =>
  (a.pitchOrder ?? 9999) - (b.pitchOrder ?? 9999) || a.name.localeCompare(b.name);

export const juryRepository = {
  /** Rounds the caller can see: all for a Super Admin, the open/closed rounds a juror judges. */
  subscribeRounds(): Subscribe<JuryRoundModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'jury_rounds' }],
        async () =>
          unwrapRows(await getSupabase().from('jury_rounds').select('*').order('created_at', { ascending: false })).map(
            mapRound,
          ),
        onNext,
        onError,
      );
  },

  /** A juror's own scores across every round (for progress on the home screen). */
  subscribeMyScores(uid: string): Subscribe<JuryScoreModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'jury_scores', filter: `juror_id=eq.${uid}` }],
        async () => unwrapRows(await getSupabase().from('jury_scores').select('*').eq('juror_id', uid)).map(mapScore),
        onNext,
        onError,
      );
  },

  /** Entry counts per round, for progress. */
  subscribeEntryCounts(): Subscribe<Record<string, number>> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'jury_entries' }],
        async () => {
          const rows = unwrapRows(await getSupabase().from('jury_entries').select('round_id'));
          const counts: Record<string, number> = {};
          for (const r of rows as Row[]) counts[String(r.round_id)] = (counts[String(r.round_id)] ?? 0) + 1;
          return counts;
        },
        onNext,
        onError,
      );
  },

  /** One round with its criteria, startups and the scores the caller may read; null when hidden. */
  subscribeRound(roundId: string): Subscribe<JuryRoundBundle | null> {
    return (onNext, onError) =>
      watchTable(
        [
          { table: 'jury_rounds', filter: `id=eq.${roundId}` },
          { table: 'jury_criteria', filter: `round_id=eq.${roundId}` },
          { table: 'jury_entries', filter: `round_id=eq.${roundId}` },
          { table: 'jury_scores', filter: `round_id=eq.${roundId}` },
        ],
        async () => {
          const sb = getSupabase();
          const [round, criteria, entries, scores] = await Promise.all([
            sb.from('jury_rounds').select('*').eq('id', roundId).maybeSingle(),
            sb.from('jury_criteria').select('*').eq('round_id', roundId).order('sort_order').order('created_at'),
            sb.from('jury_entries').select('*').eq('round_id', roundId),
            sb.from('jury_scores').select('*').eq('round_id', roundId),
          ]);
          const r = unwrap(round);
          if (!r) return null;
          return {
            round: mapRound(r),
            criteria: unwrapRows(criteria).map(mapCriterion),
            entries: unwrapRows(entries).map(mapEntry).sort(byPitchOrder),
            scores: unwrapRows(scores).map(mapScore),
          };
        },
        onNext,
        onError,
      );
  },

  /** Accounts with the Jury Member role (Super Admin only). */
  subscribeJurors(): Subscribe<JurorModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'profiles', filter: 'role=eq.jury' }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('profiles')
              .select('id, display_name, email, account_status')
              .eq('role', 'jury')
              .order('display_name'),
          ).map((d: Row) => ({
            uid: String(d.id),
            displayName: String(d.display_name ?? '') || String(d.email ?? ''),
            email: String(d.email ?? ''),
            active: d.account_status !== 'suspended',
          })),
        onNext,
        onError,
      );
  },

  /** Approved registrations that can be added as startups, startup founders first (Super Admin only). */
  subscribeImportCandidates(): Subscribe<ImportCandidateModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'registrations' }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('registrations')
              .select('id, full_name, organisation, category, reference_code')
              .eq('status', 'approved')
              .order('organisation', { nullsFirst: false })
              .limit(1000),
          )
            .map((d: Row) => ({
              id: String(d.id),
              fullName: String(d.full_name ?? ''),
              organisation: str(d.organisation),
              category: String(d.category ?? ''),
              referenceCode: String(d.reference_code ?? ''),
            }))
            .sort(
              (a, b) =>
                Number(b.category === 'startup_founder') - Number(a.category === 'startup_founder') ||
                (a.organisation ?? a.fullName).localeCompare(b.organisation ?? b.fullName),
            ),
        onNext,
        onError,
      );
  },

  upsertRound: (input: UpsertJuryRoundInput) =>
    callFunction<UpsertJuryRoundInput, { roundId: string }>(FUNCTION_NAMES.upsertJuryRound, input),
  setRoundStatus: (input: SetJuryRoundStatusInput) =>
    callFunction<SetJuryRoundStatusInput, { status: JuryRoundStatus; changed: boolean }>(
      FUNCTION_NAMES.setJuryRoundStatus,
      input,
    ),
  setPanel: (input: SetJuryPanelInput) =>
    callFunction<SetJuryPanelInput, { jurorIds: string[] }>(FUNCTION_NAMES.setJuryPanel, input),
  upsertCriterion: (input: UpsertJuryCriterionInput) =>
    callFunction<UpsertJuryCriterionInput, { criterionId: string; weightTotal: number }>(
      FUNCTION_NAMES.upsertJuryCriterion,
      input,
    ),
  deleteCriterion: (criterionId: string) =>
    callFunction<{ criterionId: string }, { ok: true }>(FUNCTION_NAMES.deleteJuryCriterion, { criterionId }),
  upsertEntry: (input: UpsertJuryEntryInput) =>
    callFunction<UpsertJuryEntryInput, { entryId: string }>(FUNCTION_NAMES.upsertJuryEntry, input),
  deleteEntry: (entryId: string) =>
    callFunction<{ entryId: string }, { ok: true }>(FUNCTION_NAMES.deleteJuryEntry, { entryId }),
  importEntries: (input: ImportJuryEntriesInput) =>
    callFunction<ImportJuryEntriesInput, { created: number; updated: number; skipped: number; notApproved: number }>(
      FUNCTION_NAMES.importJuryEntries,
      input,
    ),
  saveScore: (input: SaveJuryScoreInput) =>
    callFunction<SaveJuryScoreInput, { scoreId: string; status: JuryScoreStatus; version: number; total: number }>(
      FUNCTION_NAMES.saveJuryScore,
      input,
    ),
  declareConflict: (input: DeclareJuryConflictInput) =>
    callFunction<DeclareJuryConflictInput, { scoreId: string }>(FUNCTION_NAMES.declareJuryConflict, input),
  reopenScore: (input: ReopenJuryScoreInput) =>
    callFunction<ReopenJuryScoreInput, { changed: boolean }>(FUNCTION_NAMES.reopenJuryScore, input),
  exportResults: (roundId: string) =>
    callFunction<{ roundId: string }, ExportReportResponse>(FUNCTION_NAMES.exportJuryResults, { roundId }),
};
