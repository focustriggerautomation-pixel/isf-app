import { createHash } from 'node:crypto';
import { expect } from 'vitest';
import { TEAMS, type Capability, type Role } from '@isf/shared';
import type { Callable } from '../src/core/callable';
import { db, one, type Row } from '../src/core/db';

/** Readable test labels ("admin-1") map to stable UUIDs; the label is the default display name. */
const labels = new Map<string, string>();
export function uid(label: string): string {
  const h = createHash('sha256').update(label).digest('hex');
  const id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
  labels.set(id, label);
  return id;
}
const labelOf = (id: string) => labels.get(id) ?? id;

export async function seedTeams(): Promise<void> {
  for (const team of TEAMS) {
    await db().query(`insert into public.teams (id, name) values ($1, $2)`, [team.id, team.name]);
  }
}

export interface TestUser {
  uid: string;
  role: Role;
  caps?: Capability[];
  status?: 'active' | 'suspended';
  scope?: { memberTeamIds?: string[]; leadTeamIds?: string[]; facultyTeamIds?: string[] };
  displayName?: string;
  phone?: string | null;
  emailVerified?: boolean;
}

const emailOf = (user: Pick<TestUser, 'uid'>) => `${labelOf(user.uid)}@test.local`;

/**
 * Create an Auth user (the sign-up trigger creates the visitor profile), then
 * set the role and scope exactly as the trusted functions would.
 */
export async function createUser(user: TestUser): Promise<TestUser> {
  const displayName = user.displayName ?? labelOf(user.uid);
  await db().query(
    `insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data)
     values ($1::uuid, $2, $3::timestamptz, jsonb_build_object('display_name', $4::text))`,
    [user.uid, emailOf(user), user.emailVerified === false ? null : new Date().toISOString(), displayName],
  );
  await db().query(
    `update public.profiles set role = $2, caps = $3::text[], account_status = $4, phone = $5,
       member_team_ids = $6::text[], lead_team_ids = $7::text[], faculty_team_ids = $8::text[],
       pref_share_contact = true
     where id = $1::uuid`,
    [
      user.uid,
      user.role,
      user.caps ?? [],
      user.status ?? 'active',
      user.phone ?? null,
      user.scope?.memberTeamIds ?? [],
      user.scope?.leadTeamIds ?? [],
      user.scope?.facultyTeamIds ?? [],
    ],
  );
  return user;
}

/** Invoke an operation exactly as the `api` Edge Function would, as `user` (or signed out). */
export function call<R>(fn: Callable<R>, user: Pick<TestUser, 'uid'> | null, data: unknown): Promise<R> {
  return fn.run({ uid: user?.uid ?? null }, data);
}

export async function expectError(promise: Promise<unknown>, code: string, message?: RegExp): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
  if (message) await expect(promise).rejects.toThrow(message);
}

const camel = (k: string) => k.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
const snake = (k: string) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** A row with camelCase keys (like the app's models), for readable assertions. */
function camelRow<T = Row>(r: Row): T {
  return Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v])) as T;
}

/** Rows of a public table matching `where` (camelCase column names), as camelCase objects. */
export async function rows<T = Row>(
  table: string,
  where: Record<string, unknown> = {},
  orderBy?: string,
): Promise<T[]> {
  const keys = Object.keys(where);
  const clause = keys.length ? `where ${keys.map((k, i) => `${snake(k)}::text = $${i + 1}::text`).join(' and ')}` : '';
  const order = orderBy ? `order by ${snake(orderBy)}` : '';
  const result = await db().query(
    `select * from public.${table} ${clause} ${order}`,
    keys.map((k) => String(where[k])),
  );
  return result.map((r) => camelRow<T>(r));
}

/** The single row matching `where`, or undefined. */
export async function row<T = Row>(table: string, where: Record<string, unknown>): Promise<T | undefined> {
  return (await rows<T>(table, where))[0];
}

export async function count(table: string, where: Record<string, unknown> = {}): Promise<number> {
  return (await rows(table, where)).length;
}

export interface AuditRow {
  actorUid: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  result: string;
  details: Record<string, unknown>;
}

export async function auditEntries(action: string, entityId?: string): Promise<AuditRow[]> {
  return rows<AuditRow>('audit_logs', entityId ? { action, entityId } : { action }, 'at');
}

export interface OutboxRow {
  id: string;
  recipientUids: string[];
  type: string;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  status: string;
}

export async function outbox(type: string): Promise<OutboxRow[]> {
  return rows<OutboxRow>('notification_outbox', { type }, 'createdAt');
}

/** The event every test starts with (see resetData). */
export const TEST_EVENT = { id: 'startup-jathara-2026', name: 'ISF Startup Jathara 2026' } as const;

export const opId = (suffix: string) => `op-${suffix}-${Math.random().toString(36).slice(2, 10)}`;

/** Approve a registration through the real workflow and return its QR token. */
export async function approve(admin: TestUser, registrationId: string): Promise<string> {
  const { changeRegistrationStatus } = await import('../src/registrations');
  await call(changeRegistrationStatus, admin, { registrationId, toStatus: 'approved' });
  const pass = await one<{ token: string }>(
    db(),
    `select token from public.registration_passes where registration_id = $1::uuid`,
    [registrationId],
  );
  return String(pass?.token);
}
