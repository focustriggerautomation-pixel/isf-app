import {
  importRecordInput,
  mapSourceStatus,
  REGISTRATION_CATEGORIES,
  type ImportResponse,
  type ImportRowResult,
  type RegistrationCategory,
  type SourceSystem,
} from '@isf/shared';
import { auditNow } from '../core/audit';
import { db, one } from '../core/db';
import { logError } from '../core/log';
import { notifySuperAdmins } from '../core/notify';
import { ingestRegistration } from './ingest';

type ImportActor = { uid: string; role: 'super_admin' | 'integration' };

function mapCategory(raw: string | null | undefined): {
  category: RegistrationCategory;
  sourceCategory: string | null;
} {
  if (!raw) return { category: 'other', sourceCategory: null };
  const key = raw
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if ((REGISTRATION_CATEGORIES as readonly string[]).includes(key)) {
    return { category: key as RegistrationCategory, sourceCategory: raw };
  }
  // A form's own wording ("Startup Founder / Co-founder", "Faculty Member"…).
  const text = raw.toLowerCase();
  const hit = CATEGORY_WORDS.find(([re]) => re.test(text));
  return { category: hit ? hit[1] : 'other', sourceCategory: raw };
}

const CATEGORY_WORDS: [RegExp, RegistrationCategory][] = [
  [/\bstudent/, 'student'],
  [/\binvestor|\bvc\b|\bangel\b/, 'investor'],
  [/\bmentor/, 'mentor'],
  [/\bmedia\b|\bpress\b|journalist/, 'media'],
  [/\bfaculty|professor|lecturer|\bteacher/, 'faculty_guest'],
  [/founder|\bstartup|entrepreneur/, 'startup_founder'],
  [/\bdelegate/, 'delegate'],
];

/**
 * Import a batch of external registrations (CSV or website API). Each record
 * is upserted in its own transaction via the canonical ingest, so a retry of
 * the whole batch is safe (dedupe by source + record ID). Failures are kept on
 * the integration job for operators to reconcile (§7.2, §17.2).
 */
export async function runImport(args: {
  channel: 'csv' | 'api';
  sourceSystem: SourceSystem;
  records: unknown[];
  actor: ImportActor;
  firstRowNumber?: number;
}): Promise<ImportResponse> {
  const job = await one<{ id: string }>(
    db(),
    `insert into public.integration_jobs (channel, source_system, started_by, status, totals)
     values ($1, $2, $3, 'running', $4::jsonb) returning id`,
    [
      args.channel,
      args.sourceSystem,
      args.actor.uid,
      JSON.stringify({ received: args.records.length, created: 0, updated: 0, unchanged: 0, stale: 0, rejected: 0 }),
    ],
  );
  const jobId = job!.id;

  const results: ImportRowResult[] = [];
  let conflicts = 0;
  const first = args.firstRowNumber ?? 1;
  for (const [i, raw] of args.records.entries()) {
    const row = first + i;
    const parsed = importRecordInput.safeParse(raw);
    const sourceRecordId =
      raw && typeof raw === 'object' && typeof (raw as { sourceRecordId?: unknown }).sourceRecordId === 'string'
        ? String((raw as { sourceRecordId: string }).sourceRecordId)
        : null;
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      results.push({
        row,
        sourceRecordId,
        outcome: 'rejected',
        registrationId: null,
        message: `${issue?.path.join('.') || 'record'}: ${issue?.message ?? 'invalid'}`,
      });
      continue;
    }
    const rec = parsed.data;
    try {
      const { category, sourceCategory } = mapCategory(rec.category);
      const outcome = await db().transaction((tx) =>
        ingestRegistration(
          tx,
          {
            sourceSystem: args.sourceSystem,
            sourceRecordId: rec.sourceRecordId,
            fullName: rec.fullName,
            organisation: rec.organisation ?? null,
            category,
            sourceCategory,
            status: mapSourceStatus(rec.status),
            statusSource: 'source',
            sourceUpdatedAt: rec.sourceUpdatedAt ? new Date(rec.sourceUpdatedAt) : null,
            ownerUid: null,
            contact: {
              email: rec.email ?? null,
              phone: rec.phone ?? null,
              arrival:
                rec.arrivalMode || rec.arrivalExpectedAt || rec.pickupRequired
                  ? {
                      mode: rec.arrivalMode ?? null,
                      expectedAt: rec.arrivalExpectedAt ? new Date(rec.arrivalExpectedAt) : null,
                      pickupRequired: rec.pickupRequired ?? false,
                      pickupPoint: null,
                      notes: null,
                    }
                  : undefined,
              accessibilityNeeds: rec.accessibilityNeeds ?? undefined,
            },
          },
          args.actor,
        ),
      );
      if (outcome.conflict) conflicts++;
      results.push({
        row,
        sourceRecordId: rec.sourceRecordId,
        outcome: outcome.outcome,
        registrationId: outcome.registrationId,
        ...(outcome.conflict ? { message: 'Status differs from a decision made in the app; flagged for review.' } : {}),
      });
    } catch (error) {
      logError('import row failed', { row, error });
      results.push({
        row,
        sourceRecordId: rec.sourceRecordId,
        outcome: 'rejected',
        registrationId: null,
        message: 'Could not save this record.',
      });
    }
  }

  const totals = { received: args.records.length, created: 0, updated: 0, unchanged: 0, stale: 0, rejected: 0 };
  for (const r of results) totals[r.outcome]++;
  const errors = results
    .filter((r) => r.outcome === 'rejected')
    .slice(0, 200)
    .map((r) => ({ row: r.row, sourceRecordId: r.sourceRecordId, message: r.message ?? 'Rejected' }));
  await db().query(
    `update public.integration_jobs set finished_at = now(), status = $2, totals = $3::jsonb, errors = $4::jsonb
     where id = $1::uuid`,
    [
      jobId,
      totals.rejected === 0 ? 'completed' : totals.rejected === totals.received ? 'failed' : 'completed_with_errors',
      JSON.stringify(totals),
      JSON.stringify(errors),
    ],
  );
  await auditNow({
    actor: args.actor,
    action: 'registration.import',
    entityType: 'integrationJob',
    entityId: jobId,
    result: totals.rejected === totals.received && totals.received > 0 ? 'error' : 'success',
    details: { channel: args.channel, sourceSystem: args.sourceSystem, ...totals },
  });
  // Failed rows and app-vs-source conflicts are surfaced to Super Admins (§11.4, §17.2).
  if (totals.rejected > 0) {
    await notifySuperAdmins({ type: 'integration_failed', entityType: 'integrationJob', entityId: jobId });
  } else if (conflicts > 0) {
    await notifySuperAdmins({ type: 'registration_exception', entityType: 'integrationJob', entityId: jobId });
  }
  return { jobId, totals, results };
}
