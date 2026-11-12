import {
  canManageJury,
  deleteJuryCriterionInput,
  deleteJuryEntryInput,
  FUNCTION_NAMES,
  importJuryEntriesInput,
  JURY_WEIGHT_TOTAL,
  upsertJuryCriterionInput,
  upsertJuryEntryInput,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, isUuid, one } from '../core/db';
import { failedPrecondition, notFound, permissionDenied } from '../core/errors';
import { lockRound, requireDraft, requireNotClosed } from './common';

const ADMIN_ONLY = 'Only Super Admin can manage jury evaluation.';
const MAX_CRITERIA = 20;
const MAX_ENTRIES = 300;

/** Add or edit a scoring criterion while the round is being set up. */
export const upsertJuryCriterion = callable(
  FUNCTION_NAMES.upsertJuryCriterion,
  upsertJuryCriterionInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      const round = await lockRound(tx, data.roundId);
      requireDraft(round, 'Scoring criteria');
      if (data.criterionId) {
        const existing = isUuid(data.criterionId)
          ? await one(tx, `select id from public.jury_criteria where id = $1::uuid and round_id = $2::uuid`, [
              data.criterionId,
              round.id,
            ])
          : null;
        if (!existing) throw notFound('Criterion not found.');
      }
      const others = await one<{ n: number; weights: number }>(
        tx,
        `select count(*)::int as n, coalesce(sum(weight), 0)::int as weights from public.jury_criteria
         where round_id = $1::uuid and ($2::uuid is null or id <> $2::uuid)`,
        [round.id, data.criterionId ?? null],
      );
      if (!data.criterionId && (others?.n ?? 0) >= MAX_CRITERIA) {
        throw failedPrecondition(`A round can have at most ${MAX_CRITERIA} criteria.`);
      }
      const total = (others?.weights ?? 0) + data.weight;
      if (total > JURY_WEIGHT_TOTAL) {
        throw failedPrecondition(
          `Weights would add up to ${total}%. Lower this or another criterion so the total is 100%.`,
        );
      }
      const fields = [data.name, data.description, data.maxScore, data.weight, data.sortOrder];
      const row = await one<{ id: string }>(
        tx,
        data.criterionId
          ? `update public.jury_criteria set name = $3, description = $4, max_score = $5, weight = $6, sort_order = $7,
               updated_at = now() where id = $2::uuid and round_id = $1::uuid returning id`
          : `insert into public.jury_criteria (round_id, name, description, max_score, weight, sort_order)
             values ($1::uuid, $2, $3, $4, $5, $6) returning id`,
        data.criterionId ? [round.id, data.criterionId, ...fields] : [round.id, ...fields],
      );
      await auditInTransaction(tx, {
        actor,
        action: data.criterionId ? 'jury.criterion_updated' : 'jury.criterion_added',
        entityType: 'jury_round',
        entityId: round.id,
        details: { criterion: data.name, weight: data.weight, maxScore: data.maxScore },
      });
      return { criterionId: row!.id, weightTotal: total };
    });
  },
);

export const deleteJuryCriterion = callable(
  FUNCTION_NAMES.deleteJuryCriterion,
  deleteJuryCriterionInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      const criterion = isUuid(data.criterionId)
        ? await one<{ round_id: string; name: string }>(
            tx,
            `select round_id, name from public.jury_criteria where id = $1::uuid`,
            [data.criterionId],
          )
        : null;
      if (!criterion) throw notFound('Criterion not found.');
      const round = await lockRound(tx, criterion.round_id);
      requireDraft(round, 'Scoring criteria');
      await tx.query(`delete from public.jury_criteria where id = $1::uuid`, [data.criterionId]);
      await auditInTransaction(tx, {
        actor,
        action: 'jury.criterion_removed',
        entityType: 'jury_round',
        entityId: round.id,
        details: { criterion: criterion.name },
      });
      return { ok: true as const };
    });
  },
);

/** Add or edit a startup in a round. Startups can be added until the round closes. */
export const upsertJuryEntry = callable(
  FUNCTION_NAMES.upsertJuryEntry,
  upsertJuryEntryInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      const round = await lockRound(tx, data.roundId);
      requireNotClosed(round);
      if (data.entryId) {
        const existing = isUuid(data.entryId)
          ? await one(tx, `select id from public.jury_entries where id = $1::uuid and round_id = $2::uuid`, [
              data.entryId,
              round.id,
            ])
          : null;
        if (!existing) throw notFound('Startup not found in this round.');
      } else {
        const count = await one<{ n: number }>(
          tx,
          `select count(*)::int as n from public.jury_entries where round_id = $1::uuid`,
          [round.id],
        );
        if ((count?.n ?? 0) >= MAX_ENTRIES)
          throw failedPrecondition(`A round can have at most ${MAX_ENTRIES} startups.`);
      }
      const fields = [data.name, data.teamNames, data.sector, data.summary, data.pitchOrder ?? null];
      const row = await one<{ id: string }>(
        tx,
        data.entryId
          ? `update public.jury_entries set name = $3, team_names = $4, sector = $5, summary = $6, pitch_order = $7,
             updated_at = now() where id = $2::uuid and round_id = $1::uuid returning id`
          : `insert into public.jury_entries (round_id, name, team_names, sector, summary, pitch_order)
           values ($1::uuid, $2, $3, $4, $5, $6) returning id`,
        data.entryId ? [round.id, data.entryId, ...fields] : [round.id, ...fields],
      );
      await auditInTransaction(tx, {
        actor,
        action: data.entryId ? 'jury.entry_updated' : 'jury.entry_added',
        entityType: 'jury_round',
        entityId: round.id,
        details: { entry: data.name },
      });
      return { entryId: row!.id };
    });
  },
);

/** Remove a startup that no juror has scored yet. */
export const deleteJuryEntry = callable(
  FUNCTION_NAMES.deleteJuryEntry,
  deleteJuryEntryInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    return db().transaction(async (tx) => {
      const entry = isUuid(data.entryId)
        ? await one<{ round_id: string; name: string }>(
            tx,
            `select round_id, name from public.jury_entries where id = $1::uuid`,
            [data.entryId],
          )
        : null;
      if (!entry) throw notFound('Startup not found.');
      const round = await lockRound(tx, entry.round_id);
      requireNotClosed(round);
      const scored = await one<{ n: number }>(
        tx,
        `select count(*)::int as n from public.jury_scores where entry_id = $1::uuid`,
        [data.entryId],
      );
      if (scored?.n) {
        throw failedPrecondition(`${scored.n} juror(s) have already scored this startup, so it cannot be removed.`);
      }
      await tx.query(`delete from public.jury_entries where id = $1::uuid`, [data.entryId]);
      await auditInTransaction(tx, {
        actor,
        action: 'jury.entry_removed',
        entityType: 'jury_round',
        entityId: round.id,
        details: { entry: entry.name },
      });
      return { ok: true as const };
    });
  },
);

/**
 * Add approved registrations as startups, one per organisation: founders of
 * the same startup become one entry with their names listed. Registrations
 * already in the round are skipped.
 */
export const importJuryEntries = callable(
  FUNCTION_NAMES.importJuryEntries,
  importJuryEntriesInput,
  async ({ actor, data }) => {
    if (!canManageJury(actor)) throw permissionDenied(ADMIN_ONLY);
    const ids = [...new Set(data.registrationIds.filter(isUuid).map((id) => id.toLowerCase()))];
    return db().transaction(async (tx) => {
      const round = await lockRound(tx, data.roundId);
      requireNotClosed(round);
      const regs = await tx.query<{ id: string; full_name: string; organisation: string | null; status: string }>(
        `select id, full_name, organisation, status from public.registrations where id = any($1::uuid[])`,
        [ids],
      );
      const approved = regs.filter((r) => r.status === 'approved');
      const notApproved = ids.length - approved.length;
      const existing = await tx.query<{ id: string; name: string; team_names: string; registration_ids: string[] }>(
        `select id, name, team_names, registration_ids::text[] as registration_ids from public.jury_entries
         where round_id = $1::uuid`,
        [round.id],
      );
      const already = new Set(existing.flatMap((e) => e.registration_ids));
      const byName = new Map(existing.map((e) => [e.name.trim().toLowerCase(), e]));

      // Group the new registrations by startup (organisation, else the person's name).
      const groups = new Map<string, { name: string; people: string[]; ids: string[] }>();
      let skipped = 0;
      for (const r of approved) {
        if (already.has(r.id)) {
          skipped += 1;
          continue;
        }
        const name = (r.organisation?.trim() || r.full_name.trim()).slice(0, 120);
        const key = name.toLowerCase();
        const group = groups.get(key) ?? { name, people: [], ids: [] };
        group.people.push(r.full_name.trim());
        group.ids.push(r.id);
        groups.set(key, group);
      }

      let created = 0;
      let updated = 0;
      for (const [key, group] of groups) {
        const match = byName.get(key);
        if (match) {
          const people = [match.team_names, ...group.people].filter(Boolean).join(', ').slice(0, 300);
          await tx.query(
            `update public.jury_entries set team_names = $2, registration_ids = registration_ids || $3::uuid[],
               updated_at = now() where id = $1::uuid`,
            [match.id, people, group.ids],
          );
          updated += 1;
        } else {
          if (existing.length + created >= MAX_ENTRIES) {
            throw failedPrecondition(`A round can have at most ${MAX_ENTRIES} startups.`);
          }
          await tx.query(
            `insert into public.jury_entries (round_id, name, team_names, registration_ids)
             values ($1::uuid, $2, $3, $4::uuid[])`,
            [round.id, group.name, group.people.join(', ').slice(0, 300), group.ids],
          );
          created += 1;
        }
      }
      await auditInTransaction(tx, {
        actor,
        action: 'jury.entries_imported',
        entityType: 'jury_round',
        entityId: round.id,
        details: { created, updated, skipped, notApproved },
      });
      return { created, updated, skipped, notApproved };
    });
  },
);
