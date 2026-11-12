/**
 * Help Desk pack builder (R-01, docs/helpdesk HDP-06). Reads only published rows for the event,
 * builds the JSON file, signs it, writes helpdesk-packs/{eventId}/v{n}.json and records a
 * `ready` release. The Help Desk side validates and activates it (stages P1 to P7, phase 3).
 *
 * A failed build never fails the content publish that triggered it: the failure is logged and
 * written to helpdesk.failures with the request's trace ID, and the last good pack stays active.
 */
import {
  buildFallback,
  buildSearchIndex,
  canPublishContent,
  FUNCTION_NAMES,
  instructionLikePhrases,
  PACK_CONTRACT_VERSION,
  PACK_MAX_BYTES,
  packBody,
  packEnvelope,
  packPath,
  packRuleViolations,
  packSigningInput,
  publicPackBody,
  rebuildHelpdeskPackInput,
  type PackAnswerItem,
  type PackBody,
  type PackScope,
} from '@isf/shared';
import type { Actor } from '@isf/shared';
import { auditNow } from '../core/audit';
import { callable } from '../core/callable';
import { db, type Sql } from '../core/db';
import { eventForActor, loadEvent, type EventRecord } from '../core/events';
import { failedPrecondition, permissionDenied } from '../core/errors';
import { helpdeskPackConfig } from '../core/helpdeskPackConfig';
import { logError } from '../core/log';
import { currentTraceId } from '../core/trace';

const EVENT_LANGUAGES = ['en']; // English only for launch (OS-31)

export type PackBuildCode =
  | 'PACK_NOT_CONFIGURED'
  | 'PACK_TOO_LARGE'
  | 'PACK_SCHEMA_INVALID'
  | 'PACK_RULES_FAILED'
  | 'PACK_WRITE_FAILED'
  /** Not a failure: published text contains instruction-like phrases (HT-S04); recorded, built anyway. */
  | 'PACK_TEXT_FLAGGED';

export type PackBuildResult =
  | { ok: true; packVersion: number; path: string; sizeBytes: number }
  | { ok: false; code: PackBuildCode; detail: string };

type Row = Record<string, unknown>;
const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
const isoReq = (v: unknown) => new Date(v as string).toISOString();
const str = (v: unknown) => (v == null ? null : String(v));
const en = (text: unknown): Record<string, string> => (typeof text === 'string' && text.trim() ? { en: text } : {});
const langMap = (v: unknown): Record<string, string> =>
  Object.fromEntries(
    Object.entries((v ?? {}) as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === 'string' && !!e[1].trim(),
    ),
  );

async function readBody(sql: Sql, ev: EventRecord): Promise<PackBody> {
  const eventId = ev.id;
  const info = (await sql.query<Row>(`select * from public.event_info where id = $1`, [eventId]))[0] ?? {};
  const [faqs, items, sessions, venues, announcements] = await Promise.all([
    sql.query<Row>(`select * from public.faqs where status = 'published' and event_id = $1 order by sort_order, id`, [
      eventId,
    ]),
    sql.query<Row>(
      `select * from public.helpdesk_answers where status = 'published' and event_id = $1 order by kind, id`,
      [eventId],
    ),
    sql.query<Row>(
      `select * from public.sessions where publication_status = 'published' and event_id = $1 order by start_at, id`,
      [eventId],
    ),
    sql.query<Row>(`select * from public.venues where published and event_id = $1 order by name, id`, [eventId]),
    sql.query<Row>(
      `select * from public.announcements where publication_status = 'published' and event_id = $1
       order by published_at, id`,
      [eventId],
    ),
  ]);

  const answers: PackAnswerItem[] = [
    ...faqs.map((f) => ({
      answerId: `faq_${f.id}`,
      intent: `faq.${f.id}`,
      audience: f.audience as PackAnswerItem['audience'],
      category: (f.category as number | null) ?? null,
      questions: { [String(f.language)]: [String(f.question), ...((f.question_variants as string[]) ?? [])] },
      answer: { [String(f.language)]: String(f.answer) },
      sourceRef: str(f.source_ref) ?? `faq:${f.id}`,
      status: 'confirmed' as const,
      timeSensitive: f.time_sensitive === true,
      updatedAt: isoReq(f.updated_at),
      validUntil: iso(f.valid_until),
      requiresLookup: null,
      ownerRole: str(f.owner_role),
    })),
    ...items
      .filter((i) => i.kind === 'answer')
      .map((i) => ({
        answerId: String(i.id),
        intent: String(i.intent),
        audience: i.audience as PackAnswerItem['audience'],
        category: (i.category as number | null) ?? null,
        questions: { [String(i.language)]: (i.question_variants as string[]) ?? [] },
        answer: { [String(i.language)]: str(i.text) },
        sourceRef: str(i.source_ref) ?? `answer:${i.id}`,
        status: 'confirmed' as const,
        timeSensitive: i.time_sensitive === true,
        updatedAt: isoReq(i.updated_at),
        validUntil: iso(i.valid_until),
        requiresLookup: (i.requires_lookup as PackAnswerItem['requiresLookup']) ?? null,
        ownerRole: str(i.owner_role),
      })),
  ];

  const templates: Record<string, Record<string, string>> = {};
  for (const t of items.filter((i) => i.kind === 'template')) {
    templates[String(t.intent)] = { ...templates[String(t.intent)], ...langMapOf(t) };
  }

  const content = (['summary', 'travel', 'accommodation'] as const)
    .map((type) => ({ type, text: info[type === 'summary' ? 'summary' : `${type}_info`] }))
    .filter((c) => typeof c.text === 'string' && c.text.trim())
    .map((c) => ({
      id: `event.${c.type}`,
      type: c.type,
      text: en(c.text),
      audience: ['public' as const],
      status: 'published' as const,
      updatedAt: isoReq(info.updated_at ?? new Date()),
      validUntil: null,
    }));

  return {
    event: {
      id: eventId,
      name: ev.name,
      edition: ev.edition,
      organiser: ev.organiser,
      host: ev.host,
      timezone: ev.timezone,
      startDate: ev.scheduleFrom, // the first scheduled day (Startup Jathara: the welcome dinner, OS-24)
      endDate: ev.endDate,
      status: ev.status,
      languages: EVENT_LANGUAGES,
      defaultLanguage: 'en',
      websiteUrl: ev.websiteUrl,
      registrationUrl: ev.registrationUrl,
    },
    branding: {
      displayName: 'AI Help Desk',
      greeting: templates.greeting ?? {},
      disclosure: templates.disclosure ?? {},
    },
    contacts: {
      support: ((info.helpdesk_contacts as Row[]) ?? []).map((c) => ({
        label: String(c.label),
        phone: str(c.phone),
        email: str(c.email),
        hours: str(c.hours),
        languages: Array.isArray(c.languages) ? (c.languages as string[]) : EVENT_LANGUAGES,
      })),
      safetyRoute: langMap(info.safety_route),
      emergencyGuidance: langMap(info.emergency_guidance),
    },
    answers,
    content,
    schedule: sessions.map((s) => ({
      id: String(s.id),
      title: String(s.title),
      description: String(s.description ?? ''),
      startAt: isoReq(s.start_at),
      endAt: isoReq(s.end_at),
      timeConfirmed: s.time_confirmed === true,
      isTentative: s.is_tentative !== false,
      venueId: str(s.venue_id),
      venueName: str(s.venue_name),
      track: str(s.track),
    })),
    venues: venues.map((v) => ({
      id: String(v.id),
      name: String(v.name),
      building: str(v.building),
      room: str(v.room),
      address: str(v.address),
      accessibilityNotes: str(v.accessibility_notes),
      isConfirmed: v.is_confirmed === true,
    })),
    announcements: announcements.map((a) => ({
      id: String(a.id),
      title: String(a.title),
      body: String(a.body),
      audienceRoles: (a.audience_roles as string[]) ?? [],
      priority: String(a.priority),
      publishedAt: isoReq(a.published_at),
    })),
    quickPrompts: items
      .filter((i) => i.kind === 'quick_prompt')
      .map((i) => ({ id: String(i.id), audience: i.audience as PackAnswerItem['audience'], text: langMapOf(i) })),
    synonyms: items
      .filter((i) => i.kind === 'synonyms')
      .map((i) => ({
        intent: String(i.intent),
        phrases: { [String(i.language)]: (i.question_variants as string[]) ?? [] },
      })),
    templates,
    // shortcut: every switch stays off (fail closed) until the Super Admin feature-switch operation exists (HDP-19 section 2).
    handover: { helpRequests: { app: false, website: false, whatsapp: false } },
    features: {
      websiteEnabled: false,
      whatsappEnabled: false,
      personalLookupsApp: false,
      personalLookupsWhatsApp: false,
      helpRequestsEnabled: false,
      aiStepEnabled: false,
      languages: EVENT_LANGUAGES,
    },
    searchIndex: buildSearchIndex(answers, content),
    protectedSettings: {}, // filled once the two-approver settings record exists (D-015a(5))
  };
}

function langMapOf(item: Row): Record<string, string> {
  return typeof item.text === 'string' && item.text.trim() ? { [String(item.language)]: item.text } : {};
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function sha256Hex(text: string): Promise<string> {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

export async function hmacSha256Hex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text)));
}

async function recordFailure(
  eventId: string,
  code: PackBuildCode,
  detail: string,
  packVersion: number | null,
): Promise<void> {
  logError('helpdesk pack build failed', { code, detail: detail.slice(0, 500), packVersion });
  try {
    await db().query(
      `insert into helpdesk.failures (trace_id, event_id, channel, stage, code, pack_version)
       values ($1, $2, 'backend', 'PACK_BUILD', $3, $4)`,
      [currentTraceId() ?? crypto.randomUUID(), eventId, code, packVersion],
    );
  } catch (error) {
    logError('helpdesk failure row not written', { code, error });
  }
}

/**
 * Build, sign, store and record a new pack version from what is published now.
 *
 * Three steps, so a failure part-way never blocks later builds (phase 3 review, item 3):
 * 1. Under the event's lock, reserve the next version number and read the published content, and
 *    commit. Versions follow the order of the content snapshots, and a failed attempt burns its
 *    number, so a retry never reuses a path that may already hold a file in Storage.
 * 2. Validate, sign and upload to Storage, outside any transaction (a file is never overwritten).
 * 3. Record the release and the Help Desk's copy in one transaction. If this fails, the uploaded
 *    file is an orphan nobody references; the next build gets a new version and a new path.
 */
export async function buildHelpdeskPack(publishedByRole: string, eventId: string): Promise<PackBuildResult> {
  const config = helpdeskPackConfig();
  if (!config) {
    const detail = 'Help Desk pack store or secret is not configured';
    await recordFailure(eventId, 'PACK_NOT_CONFIGURED', detail, null);
    return { ok: false, code: 'PACK_NOT_CONFIGURED', detail };
  }
  let attempted: number | null = null;
  const done = async (result: PackBuildResult): Promise<PackBuildResult> => {
    if (!result.ok) await recordFailure(eventId, result.code, result.detail, attempted);
    return result;
  };
  const fail = (code: PackBuildCode, detail: string) => done({ ok: false, code, detail });
  const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

  // 1. Reserve a version and take the content snapshot together (committed).
  let snapshot: { packVersion: number; previous: number | null; body: PackBody };
  try {
    snapshot = await db().transaction(async (tx) => {
      await tx.query(`select pg_advisory_xact_lock(hashtext($1))`, [`helpdesk-pack:${eventId}`]);
      const previous =
        (
          await tx.query<{ v: number | null }>(
            `select max(pack_version) as v from helpdesk.pack_releases where event_id = $1`,
            [eventId],
          )
        )[0]?.v ?? null;
      const reserved = await tx.query<{ v: number }>(
        `insert into helpdesk.pack_version_counters (event_id, last_version) values ($1, coalesce($2::int, 0) + 1)
         on conflict (event_id) do update
           set last_version = greatest(helpdesk.pack_version_counters.last_version, coalesce($2::int, 0)) + 1
         returning last_version as v`,
        [eventId, previous],
      );
      return { packVersion: reserved[0]!.v, previous, body: await readBody(tx, await loadEvent(tx, eventId)) };
    });
  } catch (error) {
    return fail('PACK_WRITE_FAILED', `reserve: ${message(error)}`);
  }
  const { packVersion, previous } = snapshot;
  attempted = packVersion;

  // 2. Validate, sign, upload.
  const parsedBody = packBody.safeParse(snapshot.body);
  if (!parsedBody.success) {
    const issues = parsedBody.error.issues.slice(0, 20).map((i) => `${i.path.join('.')}: ${i.message}`);
    return fail('PACK_SCHEMA_INVALID', issues.join('; '));
  }
  const violations = packRuleViolations(parsedBody.data, { production: config.production });
  if (violations.length) return fail('PACK_RULES_FAILED', violations.join('; '));
  // HT-S04: instruction-like text in published content is flagged at ingest (ids only, no text in logs).
  // It has no effect: the Help Desk only ever shows content as plain text.
  const flagged = [
    ...parsedBody.data.answers.map((a) => ({
      id: a.answerId,
      text: [...Object.values(a.questions).flat(), ...Object.values(a.answer)].join(' '),
    })),
    ...parsedBody.data.content.map((x) => ({ id: x.id, text: Object.values(x.text).join(' ') })),
  ].filter((x) => instructionLikePhrases(x.text).length > 0);
  if (flagged.length) {
    await recordFailure(eventId, 'PACK_TEXT_FLAGGED', `items: ${flagged.map((f) => f.id).join(', ')}`, packVersion);
  }

  const meta = {
    contractVersion: PACK_CONTRACT_VERSION,
    eventId: eventId,
    packVersion,
    previousPackVersion: previous,
    builtAt: new Date().toISOString(),
    publishedBy: `role:${publishedByRole}`,
  };
  const { file, contentHash, fileBytes } = await signedFile(config.secret, meta, parsedBody.data, 'full');
  // HT-O04: the public-only copy, served from the static host while the database is down.
  const publicCopy = await signedFile(config.secret, meta, publicPackBody(parsedBody.data), 'public');
  if (fileBytes > PACK_MAX_BYTES) return fail('PACK_TOO_LARGE', `${fileBytes} bytes (limit ${PACK_MAX_BYTES})`);
  const envelope = packEnvelope.safeParse(JSON.parse(file));
  if (!envelope.success) return fail('PACK_SCHEMA_INVALID', envelope.error.issues[0]?.message ?? '');

  const path = packPath(eventId, packVersion);
  try {
    await config.store.put(path, file);
  } catch (error) {
    return fail('PACK_WRITE_FAILED', `storage: ${message(error)}`);
  }

  // 3. Record the release and the copy the Help Desk reads (Storage cannot act as its role).
  try {
    await db().transaction(async (tx) => {
      await tx.query(
        `insert into helpdesk.pack_releases (event_id, pack_version, path, content_hash, size_bytes, status)
         values ($1, $2, $3, $4, $5, 'ready')`,
        [eventId, packVersion, path, contentHash, fileBytes],
      );
      await tx.query(
        `insert into helpdesk.pack_files (event_id, pack_version, body, public_body) values ($1, $2, $3, $4)`,
        [eventId, packVersion, file, publicCopy.file],
      );
      // The static fallback content (HD-20, HDP-11 section 5) goes with every release.
      await tx.query(
        `insert into public.helpdesk_fallback (event_id, pack_version, body, built_at) values ($1, $2, $3::jsonb, now())
         on conflict (event_id) do update set pack_version = excluded.pack_version, body = excluded.body,
           built_at = excluded.built_at
         where public.helpdesk_fallback.pack_version < excluded.pack_version`,
        [eventId, packVersion, buildFallback(parsedBody.data, packVersion)],
      );
    });
  } catch (error) {
    // The Storage file stays as an unreferenced orphan; nothing is reused or overwritten.
    return fail('PACK_WRITE_FAILED', `record: ${message(error)}`);
  }
  return done({ ok: true, packVersion, path, sizeBytes: fileBytes });
}

/** Signs one pack file. The body is spliced in as the exact bytes the hash covers. */
async function signedFile(
  secret: string,
  meta: { eventId: string; packVersion: number } & Record<string, unknown>,
  body: PackBody,
  scope: PackScope,
) {
  const bodyJson = JSON.stringify(body);
  const contentHash = `sha256:${await sha256Hex(bodyJson)}`;
  const hmac = await hmacSha256Hex(secret, packSigningInput(meta.eventId, meta.packVersion, contentHash, scope));
  const head = {
    ...meta,
    contentHash,
    hmac: `hmac-sha256:${hmac}`,
    sizeBytes: new TextEncoder().encode(bodyJson).length,
  };
  const file = `${JSON.stringify(head).slice(0, -1)},"body":${bodyJson}}`;
  return { file, contentHash, fileBytes: new TextEncoder().encode(file).length };
}

/** Called at the end of every content publish, for the event the actor edits; never throws. */
export async function refreshHelpdeskPack(actor: Pick<Actor, 'uid' | 'role'>, eventId?: string): Promise<void> {
  try {
    const id = eventId ?? (await eventForActor(db(), actor)).id;
    // A write failure is usually transient; one retry takes a new version and a new path.
    const first = await buildHelpdeskPack(actor.role, id);
    if (!first.ok && first.code === 'PACK_WRITE_FAILED') await buildHelpdeskPack(actor.role, id);
  } catch (error) {
    logError('helpdesk pack refresh failed', { error });
  }
}

/** Super Admin "rebuild" button (R-01). Unlike the automatic refresh, it reports the failure. */
export const rebuildHelpdeskPack = callable(
  FUNCTION_NAMES.rebuildHelpdeskPack,
  rebuildHelpdeskPackInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can rebuild the Help Desk pack.');
    const eventId = (await eventForActor(db(), actor)).id;
    const result = await buildHelpdeskPack(actor.role, eventId);
    await auditNow({
      actor,
      action: 'helpdesk.pack_rebuilt',
      entityType: 'helpdesk_pack',
      entityId: eventId,
      result: result.ok ? 'success' : 'error',
      details: {
        reason: data.reason,
        packVersion: result.ok ? result.packVersion : null,
        code: result.ok ? null : result.code,
      },
    });
    if (!result.ok) throw failedPrecondition(`The Help Desk pack was not built (${result.code}).`, result.code);
    return { packVersion: result.packVersion, sizeBytes: result.sizeBytes };
  },
);
