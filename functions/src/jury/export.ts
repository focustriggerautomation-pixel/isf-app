import {
  canManageJury,
  computeJuryResults,
  exportJuryResultsInput,
  FUNCTION_NAMES,
  JURY_SCORE_STATUS_LABELS,
  juryTotal,
  toIstParts,
  type ExportReportResponse,
  type JuryScoreStatus,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { permissionDenied } from '../core/errors';
import { toCsv, type Cell } from '../reports/csv';
import { lockRound, readCriteria } from './common';

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Leaderboard CSV for a round: rank, startup, average out of 100, how many
 * jurors submitted, the spread, the average per criterion, and each juror's
 * total. Recorded as an export job and audited like other exports.
 */
export const exportJuryResults = callable(
  FUNCTION_NAMES.exportJuryResults,
  exportJuryResultsInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied('Only Super Admin can export jury results.');
    const sql = db();
    const round = await lockRound(sql, data.roundId, 'share');
    const criteria = await readCriteria(sql, round.id);
    const entries = await sql.query<{ id: string; name: string; team_names: string; sector: string }>(
      `select id, name, team_names, sector from public.jury_entries where round_id = $1::uuid`,
      [round.id],
    );
    const scores = await sql.query<{
      id: string;
      entry_id: string;
      juror_id: string;
      marks: Record<string, number>;
      status: JuryScoreStatus;
    }>(`select id, entry_id, juror_id, marks, status from public.jury_scores where round_id = $1::uuid`, [round.id]);
    const jurors = await sql.query<{ id: string; display_name: string }>(
      `select id, display_name from public.profiles where id = any($1::uuid[])`,
      [round.juror_ids],
    );
    const jurorName = new Map(jurors.map((j) => [j.id, j.display_name || 'Jury member']));
    const results = computeJuryResults({
      criteria,
      entries,
      jurorIds: round.juror_ids,
      scores: scores.map((s) => ({
        id: s.id,
        entryId: s.entry_id,
        jurorId: s.juror_id,
        marks: s.marks,
        status: s.status,
      })),
    });
    const entryById = new Map(entries.map((e) => [e.id, e]));

    const headers = [
      'Rank',
      'Startup',
      'Team',
      'Sector',
      'Average (out of 100)',
      'Jurors submitted',
      'Conflicts declared',
      'Not yet scored',
      'Lowest total',
      'Highest total',
      ...criteria.map((c) => `${c.name} (${c.weight}%) avg %`),
      ...round.juror_ids.map((id) => `Juror: ${jurorName.get(id) ?? 'Jury member'}`),
    ];
    const rows: Cell[][] = results.entries.map((r) => {
      const entry = entryById.get(r.entryId);
      return [
        r.rank ?? '',
        r.name,
        entry?.team_names ?? '',
        entry?.sector ?? '',
        r.average ?? '',
        r.submitted,
        r.conflicts,
        r.pending,
        r.spread?.min ?? '',
        r.spread?.max ?? '',
        ...criteria.map((c) => r.criterionAverages[c.id] ?? ''),
        ...round.juror_ids.map((jurorId) => {
          const s = scores.find((x) => x.entry_id === r.entryId && x.juror_id === jurorId);
          if (!s) return '';
          return s.status === 'submitted' ? juryTotal(criteria, s.marks) : JURY_SCORE_STATUS_LABELS[s.status];
        }),
      ];
    });

    const csv = toCsv(headers, rows);
    const p = toIstParts(new Date());
    const slug =
      round.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'round';
    const fileName = `isf-jury-${slug}-${p.year}${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}.csv`;

    const jobId = await sql.transaction(async (tx) => {
      const job = await one<{ id: string }>(
        tx,
        `insert into public.export_jobs (type, requested_by, requested_by_role, row_count, truncated, reason)
         values ('jury_results', $1, $2, $3, false, null) returning id`,
        [actor.uid, actor.role, rows.length],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'report.exported',
        entityType: 'export',
        entityId: job!.id,
        details: { type: 'jury_results', roundId: round.id, rows: rows.length },
      });
      return job!.id;
    });

    return {
      jobId,
      fileName,
      mimeType: 'text/csv',
      rowCount: rows.length,
      truncated: false,
      csv,
    } satisfies ExportReportResponse;
  },
);
