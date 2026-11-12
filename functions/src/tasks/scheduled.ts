import { db, one } from '../core/db';

/*
 * The scans themselves are SQL functions run by pg_cron (see
 * supabase/migrations/*_scheduled_jobs.sql); these wrappers run them on
 * demand, with an explicit clock for tests.
 */

/** Notify coordinators and leads once about each overdue task (§11.3). */
export async function scanOverdueTasks(at: Date = new Date()): Promise<number> {
  const row = await one<{ n: number }>(db(), `select app.scan_overdue_tasks($1::timestamptz) as n`, [at.toISOString()]);
  return row?.n ?? 0;
}

/** Remind assignees about shifts starting within the next hour (§11.2). */
export async function remindUpcomingShifts(at: Date = new Date()): Promise<number> {
  const row = await one<{ n: number }>(db(), `select app.remind_upcoming_shifts($1::timestamptz) as n`, [
    at.toISOString(),
  ]);
  return row?.n ?? 0;
}
