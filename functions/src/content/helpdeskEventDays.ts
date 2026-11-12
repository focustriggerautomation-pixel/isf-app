/**
 * Phase 9 (HDP-31, event days): the two things the on-call team does during the event.
 * - setHelpdeskMode: switch the Help Desk between normal, predefined only and contacts only
 *   (HDP-11 section 4; playbooks P4 and P6, FM-13). Super Admin only, reason required, audited.
 *   The workers pick it up within 30 seconds; no pack build and no deploy.
 * - saveHelpdeskIncident / listHelpdeskIncidents: the incident log and its blameless review
 *   (HDP-23 sections 3 and 4), the exit criterion of this phase.
 */
import {
  FUNCTION_NAMES,
  helpdeskIncidentInput,
  isSuperAdmin,
  listHelpdeskIncidentsInput,
  setHelpdeskModeInput,
  type HelpdeskIncident,
  type HelpdeskMode,
} from '@isf/shared';
import { z } from 'zod';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Row } from '../core/db';
import { permissionDenied } from '../core/errors';
import { eventForActor } from '../core/events';
import { mustManageHelpdesk } from './helpdeskTools';

export const setHelpdeskMode = callable(
  FUNCTION_NAMES.setHelpdeskMode,
  setHelpdeskModeInput,
  async ({ actor, data }) => {
    // HDP-19 section 2: feature switches are Super Admin's; the reason is kept with the audit row.
    if (!isSuperAdmin(actor)) throw permissionDenied('Only Super Admin can switch the Help Desk mode.');
    return db().transaction(async (tx) => {
      const eventId = (await eventForActor(tx, actor)).id;
      const prev = await one<{ mode: HelpdeskMode }>(
        tx,
        `select mode from helpdesk.runtime_modes where event_id = $1 for update`,
        [eventId],
      );
      await tx.query(
        `insert into helpdesk.runtime_modes (event_id, mode, reason, set_by, set_at)
       values ($1, $2, $3, $4, now())
       on conflict (event_id) do update set mode = excluded.mode, reason = excluded.reason,
         set_by = excluded.set_by, set_at = excluded.set_at`,
        [eventId, data.mode, data.reason, actor.uid],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk.mode_set',
        entityType: 'event',
        entityId: eventId,
        details: { mode: data.mode, previous: prev?.mode ?? 'normal', reason: data.reason },
      });
      return { eventId, mode: data.mode };
    });
  },
);

export const toIncident = (r: Row): HelpdeskIncident => ({
  id: String(r.id),
  eventId: String(r.event_id),
  playbook: r.playbook as HelpdeskIncident['playbook'],
  severity: r.severity as HelpdeskIncident['severity'],
  status: r.status as HelpdeskIncident['status'],
  summary: String(r.summary),
  detail: String(r.detail ?? ''),
  traceId: r.trace_id == null ? null : String(r.trace_id),
  packVersion: r.pack_version == null ? null : Number(r.pack_version),
  modeUsed: r.mode_used == null ? null : String(r.mode_used),
  startedAt: new Date(r.started_at as string).toISOString(),
  resolvedAt: r.resolved_at ? new Date(r.resolved_at as string).toISOString() : null,
  review: r.review == null ? null : String(r.review),
  reviewedAt: r.reviewed_at ? new Date(r.reviewed_at as string).toISOString() : null,
});

export const saveHelpdeskIncident = callable(
  FUNCTION_NAMES.saveHelpdeskIncident,
  z.object({ incident: helpdeskIncidentInput }),
  async ({ actor, data }) => {
    mustManageHelpdesk(actor);
    const i = data.incident;
    return db().transaction(async (tx) => {
      const eventId = (await eventForActor(tx, actor)).id;
      // The timestamps follow the status, so a resolved incident always carries when it was resolved.
      const row = await one<Row>(
        tx,
        `insert into public.helpdesk_incidents (id, event_id, playbook, severity, status, summary, detail,
           trace_id, pack_version, mode_used, review, opened_by,
           resolved_at, reviewed_at)
         values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12,
           case when $5 in ('resolved', 'reviewed') then now() end,
           case when $5 = 'reviewed' then now() end)
         on conflict (id) do update set
           playbook = excluded.playbook, severity = excluded.severity, status = excluded.status,
           summary = excluded.summary, detail = excluded.detail, trace_id = excluded.trace_id,
           pack_version = excluded.pack_version, mode_used = excluded.mode_used, review = excluded.review,
           resolved_at = case when excluded.status = 'open' then null
             else coalesce(public.helpdesk_incidents.resolved_at, now()) end,
           reviewed_at = case when excluded.status = 'reviewed'
             then coalesce(public.helpdesk_incidents.reviewed_at, now()) end,
           updated_at = now()
         returning *`,
        [
          i.id ?? null,
          eventId,
          i.playbook,
          i.severity,
          i.status,
          i.summary,
          i.detail,
          i.traceId,
          i.packVersion,
          i.modeUsed,
          i.review,
          actor.uid,
        ],
      );
      await auditInTransaction(tx, {
        actor,
        action: 'helpdesk.incident_saved',
        entityType: 'helpdesk_incident',
        entityId: String(row!.id),
        details: { playbook: i.playbook, severity: i.severity, status: i.status },
      });
      return toIncident(row!);
    });
  },
);

export const listHelpdeskIncidents = callable(
  FUNCTION_NAMES.listHelpdeskIncidents,
  listHelpdeskIncidentsInput,
  async ({ actor, data }) => {
    mustManageHelpdesk(actor);
    const sql = db();
    const eventId = (await eventForActor(sql, actor)).id;
    const rows = await sql.query<Row>(
      `select * from public.helpdesk_incidents where event_id = $1 order by started_at desc limit $2`,
      [eventId, data.limit],
    );
    return { incidents: rows.map(toIncident) };
  },
);
