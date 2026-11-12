import {
  canExportReports,
  CHECKIN_STATUS_LABELS,
  exportReportInput,
  FUNCTION_NAMES,
  MAX_EXPORT_ROWS,
  OVERDUE_TASK_STATUSES,
  REGISTRATION_CATEGORIES,
  REGISTRATION_CATEGORY_LABELS,
  REGISTRATION_STATUS_LABELS,
  REGISTRATION_STATUSES,
  RESTRICTED_EXPORT_TYPES,
  ROLE_LABELS,
  STAFF_ROLES,
  TASK_STATUS_LABELS,
  TEAMS,
  toIstParts,
  type ExportReportResponse,
  type ExportType,
  type RegistrationCategory,
  type RegistrationStatus,
  type Role,
  type TaskStatus,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one, type Row } from '../core/db';
import { permissionDenied } from '../core/errors';
import { istStamp, toCsv, type Cell } from './csv';

interface Table {
  headers: string[];
  rows: Cell[][];
  truncated: boolean;
}

const teamName = (id: unknown) => TEAMS.find((t) => t.id === id)?.name ?? String(id ?? '');
const teamNames = (ids: unknown) => ((ids as string[] | null) ?? []).map(teamName).join('; ');

/** At most MAX_EXPORT_ROWS rows; one extra row is read to detect truncation. */
async function limited<T = Row>(text: string, params: unknown[] = []) {
  const rows = await db().query<T>(`${text} limit ${MAX_EXPORT_ROWS + 1}`, params);
  return { rows: rows.slice(0, MAX_EXPORT_ROWS), truncated: rows.length > MAX_EXPORT_ROWS };
}

/** Display names of staff accounts (checkers, assignees, attendees). */
async function staffNames(): Promise<Map<string, string>> {
  const rows = await db().query<{ id: string; display_name: string }>(
    `select id, display_name from public.profiles where role = any($1::text[])`,
    [[...STAFF_ROLES]],
  );
  return new Map(rows.map((r) => [r.id, r.display_name]));
}

const label = <K extends string>(labels: Record<K, string>, value: unknown) => labels[value as K] ?? (value as string);

/**
 * Each builder selects only the columns its report needs (§10.6 data
 * minimisation): no e-mail addresses anywhere, phone numbers only in the
 * staff roster and the restricted travel list, no requester names in the
 * restricted assistance report.
 */
const BUILDERS: Record<ExportType, () => Promise<Table>> = {
  async registrations() {
    const { rows, truncated } = await limited<Row>(
      `select reference_code, full_name, organisation, category, status, check_in_status, source_system, created_at
       from public.registrations order by created_at`,
    );
    return {
      headers: ['Reference', 'Name', 'Organisation', 'Category', 'Status', 'Check-in', 'Source', 'Registered at'],
      rows: rows.map((r) => [
        r.reference_code as string,
        r.full_name as string,
        r.organisation as string | null,
        label(REGISTRATION_CATEGORY_LABELS, r.category as RegistrationCategory),
        label(REGISTRATION_STATUS_LABELS, r.status as RegistrationStatus),
        label(CHECKIN_STATUS_LABELS, r.check_in_status),
        r.source_system as string,
        istStamp(r.created_at),
      ]),
      truncated,
    };
  },

  async checkins() {
    const { rows, truncated } = await limited<Row>(
      `select r.reference_code, r.full_name, c.status, c.method, c.checked_in_at, c.checked_in_by, c.check_in_count,
         c.reversed_at
       from public.checkins c join public.registrations r on r.id = c.registration_id order by c.checked_in_at`,
    );
    const names = await staffNames();
    return {
      headers: ['Reference', 'Name', 'Status', 'Method', 'Checked in at', 'Checked in by', 'Scans', 'Reversed at'],
      rows: rows.map((r) => [
        r.reference_code as string,
        r.full_name as string,
        label(CHECKIN_STATUS_LABELS, r.status),
        r.method as string,
        istStamp(r.checked_in_at),
        names.get(String(r.checked_in_by)) ?? '',
        r.check_in_count as number,
        istStamp(r.reversed_at),
      ]),
      truncated,
    };
  },

  async volunteer_roster() {
    const { rows, truncated } = await limited<Row>(
      `select display_name, role, member_team_ids, lead_team_ids, faculty_team_ids, account_status, phone
       from public.profiles where role = any($1::text[]) order by display_name`,
      [[...STAFF_ROLES]],
    );
    return {
      headers: ['Name', 'Role', 'Member of', 'Leads', 'Supervises', 'Account', 'Phone'],
      rows: rows.map((r) => [
        r.display_name as string,
        label(ROLE_LABELS, r.role as Role),
        teamNames(r.member_team_ids),
        teamNames(r.lead_team_ids),
        teamNames(r.faculty_team_ids),
        r.account_status as string,
        r.phone as string | null,
      ]),
      truncated,
    };
  },

  async tasks() {
    const { rows, truncated } = await limited<Row>(
      `select title, team_id, status, priority, start_at, due_at, assignee_ids, responsible_faculty_name, completed_at
       from public.tasks order by created_at`,
    );
    const names = await staffNames();
    const now = Date.now();
    return {
      headers: [
        'Title',
        'Team',
        'Status',
        'Priority',
        'Starts',
        'Due',
        'Overdue',
        'Assignees',
        'Coordinator',
        'Completed at',
      ],
      rows: rows.map((r) => {
        const due = r.due_at as Date | null;
        const status = r.status as TaskStatus;
        const overdue = !!due && new Date(due).getTime() < now && OVERDUE_TASK_STATUSES.includes(status);
        return [
          r.title as string,
          teamName(r.team_id),
          label(TASK_STATUS_LABELS, status),
          r.priority as string,
          istStamp(r.start_at),
          istStamp(due),
          overdue ? 'yes' : 'no',
          ((r.assignee_ids as string[]) ?? []).map((u) => names.get(u) ?? u).join('; '),
          r.responsible_faculty_name as string | null,
          istStamp(r.completed_at),
        ];
      }),
      truncated,
    };
  },

  async attendance() {
    const { rows: shifts, truncated } = await limited<Row>(
      `select id, title, team_id, start_at, end_at, status, assignee_ids from public.shifts order by start_at`,
    );
    const names = await staffNames();
    const records = await db().query<Row>(
      `select shift_id, user_id, status, check_in_at, check_out_at, method from public.attendance
       where shift_id = any($1::uuid[])`,
      [shifts.map((s) => s.id)],
    );
    const byKey = new Map(records.map((a) => [`${a.shift_id}_${a.user_id}`, a]));
    const rows: Cell[][] = [];
    for (const s of shifts) {
      for (const uid of (s.assignee_ids as string[]) ?? []) {
        const a = byKey.get(`${s.id}_${uid}`);
        rows.push([
          s.title as string,
          teamName(s.team_id),
          istStamp(s.start_at),
          istStamp(s.end_at),
          s.status as string,
          names.get(uid) ?? uid,
          a ? (a.status as string) : 'not recorded',
          istStamp(a?.check_in_at),
          istStamp(a?.check_out_at),
          a ? (a.method as string) : '',
        ]);
      }
    }
    return {
      headers: ['Shift', 'Team', 'Starts', 'Ends', 'Shift status', 'Assignee', 'Attendance', 'In', 'Out', 'Recorded'],
      rows,
      truncated,
    };
  },

  async travel() {
    const { rows, truncated } = await limited<Row>(
      `select r.reference_code, r.full_name, r.active_volunteer_id, c.phone, c.arrival
       from public.registrations r left join public.registration_contacts c on c.registration_id = r.id
       where r.status = 'approved' order by r.full_name`,
    );
    return {
      headers: [
        'Reference',
        'Name',
        'Phone',
        'Arrival mode',
        'Expected at',
        'Pickup',
        'Pickup point',
        'Notes',
        'Assigned volunteer',
      ],
      rows: rows.map((r) => {
        const arrival = (r.arrival ?? {}) as Record<string, unknown>;
        return [
          r.reference_code as string,
          r.full_name as string,
          r.phone as string | null,
          arrival.mode as string | null,
          istStamp(arrival.expectedAt),
          arrival.pickupRequired ? 'yes' : 'no',
          arrival.pickupPoint as string | null,
          arrival.notes as string | null,
          r.active_volunteer_id ? 'yes' : 'no',
        ];
      }),
      truncated,
    };
  },

  async assistance() {
    const { rows, truncated } = await limited<Row>(
      `select created_at, kind, category, team_id, priority, status, requester_role, description,
         escalated_to_faculty_id, resolution, resolved_at
       from public.assistance_requests order by created_at`,
    );
    return {
      headers: [
        'Created',
        'Kind',
        'Category',
        'Team',
        'Priority',
        'Status',
        'Raised by (role)',
        'Description',
        'Escalated',
        'Resolution',
        'Resolved at',
      ],
      rows: rows.map((r) => [
        istStamp(r.created_at),
        r.kind as string,
        r.category as string,
        teamName(r.team_id),
        r.priority as string,
        r.status as string,
        label(ROLE_LABELS, r.requester_role as Role),
        r.description as string,
        r.escalated_to_faculty_id ? 'yes' : 'no',
        r.resolution as string | null,
        istStamp(r.resolved_at),
      ]),
      truncated,
    };
  },

  async category_summary() {
    const statuses = REGISTRATION_STATUSES.filter((s) => s !== 'draft');
    const counts = await db().query<{ category: string; status: string; n: number }>(
      `select category, status, count(*)::int as n from public.registrations where status <> 'draft' group by 1, 2`,
    );
    const get = (category: string, status: string) =>
      counts.find((c) => c.category === category && c.status === status)?.n ?? 0;
    return {
      headers: ['Category', 'Total', ...statuses.map((s) => REGISTRATION_STATUS_LABELS[s])],
      rows: REGISTRATION_CATEGORIES.map((category) => {
        const byStatus = statuses.map((s) => get(category, s));
        return [REGISTRATION_CATEGORY_LABELS[category], byStatus.reduce((a, b) => a + b, 0), ...byStatus];
      }),
      truncated: false,
    };
  },
};

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Permission-controlled, data-minimised, audited CSV export (§10.6). Every
 * export writes an exportJobs record and an audit entry; restricted exports
 * also carry the reason the admin gave.
 */
export const exportReport = callable(FUNCTION_NAMES.exportReport, exportReportInput, async ({ actor, data }) => {
  if (!canExportReports(actor)) throw permissionDenied('Only Super Admin can export reports.');
  const table = await BUILDERS[data.type]();
  const csv = toCsv(table.headers, table.rows);
  const p = toIstParts(new Date());
  const fileName = `isf-jathara-${data.type.replace(/_/g, '-')}-${p.year}${pad(p.month)}${pad(p.day)}-${pad(p.hour)}${pad(p.minute)}.csv`;
  const restricted = RESTRICTED_EXPORT_TYPES.includes(data.type);

  const jobId = await db().transaction(async (tx) => {
    const job = await one<{ id: string }>(
      tx,
      `insert into public.export_jobs (type, requested_by, requested_by_role, row_count, truncated, reason)
       values ($1, $2, $3, $4, $5, $6) returning id`,
      [data.type, actor.uid, actor.role, table.rows.length, table.truncated, data.reason ?? null],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'report.exported',
      entityType: 'export',
      entityId: job!.id,
      details: { type: data.type, rows: table.rows.length, restricted, reason: data.reason ?? null },
    });
    return job!.id;
  });

  return {
    jobId,
    fileName,
    mimeType: 'text/csv',
    rowCount: table.rows.length,
    truncated: table.truncated,
    csv,
  } satisfies ExportReportResponse;
});
