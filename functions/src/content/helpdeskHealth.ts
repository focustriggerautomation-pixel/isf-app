/**
 * Phase 8 (HDP-31, launch): the Help Desk health board read through the api (HDP-26 N-08).
 * The scan itself runs in `helpdesk-ops` and saves its report in helpdesk.scan_runs; this reads
 * that report, the recent failure codes and each event's pack state, so the on-call team needs
 * neither the ops secret nor a terminal (HDP-23 section 2). Read-only.
 */
import {
  FUNCTION_NAMES,
  getHelpdeskHealthInput,
  type HelpdeskEventHealth,
  type HelpdeskHealth,
  type HelpdeskMode,
  type HelpdeskScanRun,
} from '@isf/shared';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { mustManageHelpdesk } from './helpdeskTools';

export const getHelpdeskHealth = callable(
  FUNCTION_NAMES.getHelpdeskHealth,
  getHelpdeskHealthInput,
  async ({ actor }): Promise<HelpdeskHealth> => {
    mustManageHelpdesk(actor);
    const sql = db();
    const [scanRow, failures, events] = await Promise.all([
      one<{ at: string; overall: string; results: Partial<HelpdeskScanRun> | null }>(
        sql,
        `select at, overall, results from helpdesk.scan_runs order by at desc limit 1`,
      ),
      sql.query<{ code: string; count: number }>(
        `select code, count(*)::int as count from helpdesk.failures
         where at > now() - interval '1 hour' group by code order by count desc, code`,
      ),
      sql.query<{
        event_id: string;
        name: string;
        active_version: number | null;
        newest_version: number | null;
        newest_status: string | null;
        newest_error: string | null;
        mode: HelpdeskMode | null;
        mode_reason: string | null;
        mode_set_at: string | null;
      }>(
        `select e.id as event_id, e.name,
                a.pack_version as active_version,
                r.pack_version as newest_version, r.status as newest_status, r.error_code as newest_error,
                m.mode, m.reason as mode_reason, m.set_at as mode_set_at
         from public.events e
         left join helpdesk.active_packs a on a.event_id = e.id
         left join lateral (
           select pack_version, status, error_code from helpdesk.pack_releases
           where event_id = e.id order by pack_version desc limit 1
         ) r on true
         left join helpdesk.runtime_modes m on m.event_id = e.id
         where e.status <> 'archived'
         order by e.is_current desc, e.start_date, e.id`,
      ),
    ]);

    const at = scanRow ? new Date(scanRow.at).toISOString() : null;
    return {
      checkedAt: new Date().toISOString(),
      scan: at ? { at, overall: scanRow!.overall, lines: scanRow!.results?.lines ?? [] } : null,
      scanAgeMinutes: at ? Math.round((Date.now() - new Date(at).getTime()) / 60_000) : null,
      failures,
      events: events.map((e): HelpdeskEventHealth => ({
        eventId: e.event_id,
        eventName: e.name,
        activePackVersion: e.active_version,
        newestRelease: e.newest_version
          ? { packVersion: e.newest_version, status: String(e.newest_status), errorCode: e.newest_error }
          : null,
        // No row means normal (HDP-11 section 4).
        mode: e.mode ?? 'normal',
        modeReason: e.mode ? e.mode_reason : null,
        modeSetAt: e.mode_set_at ? new Date(e.mode_set_at).toISOString() : null,
      })),
    };
  },
);
