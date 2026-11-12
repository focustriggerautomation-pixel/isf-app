/**
 * AI Help Desk phase 2 backend (docs/helpdesk HDP-29 R-01 to R-05): content operations, the
 * pack builder against the shared contract, the lookup function and the help-request origin.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HELPDESK_TEMPLATE_KEYS, PACK_MAX_BYTES, packEnvelope, packSigningInput, type PackEnvelope } from '@isf/shared';
import { createAssistanceRequest } from '../src/assignments';
import { db } from '../src/core/db';
import { setHelpdeskPackConfig, type PackStore } from '../src/core/helpdeskPackConfig';
import { saveFaq, saveHelpdeskItem, updateEventInfo, withdrawHelpdeskItem } from '../src/content/helpdeskContent';
import { buildHelpdeskPack, hmacSha256Hex, rebuildHelpdeskPack, sha256Hex } from '../src/content/helpdeskPack';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import {
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  row,
  rows,
  seedTeams,
  TEST_EVENT as EVENT,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const visitor2: TestUser = { uid: uid('visitor-2'), role: 'visitor' };
const suspended: TestUser = { uid: uid('visitor-3'), role: 'visitor', status: 'suspended' };
const volunteer: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };

const SECRET = 'test-pack-secret';
let files: Map<string, string>;
const memoryStore = (): PackStore => ({
  async put(path, body) {
    if (files.has(path)) throw new Error('exists');
    files.set(path, body);
  },
});
const configure = (production = false, store: PackStore = memoryStore()) =>
  setHelpdeskPackConfig({ store, secret: SECRET, production });

const faq = (over: Record<string, unknown> = {}) => ({
  question: 'Where is the event held?',
  answer: 'At GIET University, Gunupur, Odisha.',
  order: 1,
  published: true,
  ...over,
});

const latestPack = (): PackEnvelope => {
  const last = [...files.keys()].sort((a, b) => Number(a.match(/v(\d+)/)![1]) - Number(b.match(/v(\d+)/)![1])).pop();
  return packEnvelope.parse(JSON.parse(files.get(last!)!));
};
const failures = () =>
  testPg()
    .query<{ code: string; stage: string }>(`select code, stage from helpdesk.failures order by id`)
    .then((r) => r.rows);

beforeEach(async () => {
  files = new Map();
  setHelpdeskPackConfig(null);
  await testPg().exec(
    `truncate helpdesk.pack_releases, helpdesk.active_packs, helpdesk.failures, helpdesk.pack_version_counters restart identity cascade`,
  );
  await seedTeams();
  for (const u of [admin, lead, visitor, visitor2, suspended, volunteer]) await createUser(u);
});
afterEach(() => setHelpdeskPackConfig(null));

describe('saveFaq (R-02)', () => {
  it('only Super Admin saves; versions, history and audit are kept', async () => {
    await expectError(call(saveFaq, lead, { id: 'venue', faq: faq() }), 'permission-denied');
    expect(await call(saveFaq, admin, { id: 'venue', faq: faq() })).toEqual({ id: 'venue', version: 1 });
    expect(await row('faqs', { id: 'venue' })).toMatchObject({
      status: 'published',
      published: true,
      version: 1,
      audience: ['public'],
      eventId: EVENT.id,
    });
    await call(saveFaq, admin, { id: 'venue', faq: faq({ published: false }) });
    expect(await row('faqs', { id: 'venue' })).toMatchObject({ status: 'withdrawn', published: false, version: 2 });
    expect((await rows('faq_history', { faqId: 'venue' }, 'version')).map((h) => h.action)).toEqual([
      'published',
      'withdrawn',
    ]);
    expect(await auditEntries('faq.saved', 'venue')).toHaveLength(2);
  });

  it('an unpublished new FAQ is a draft; omitted Help Desk fields keep their stored values', async () => {
    await call(saveFaq, admin, { id: 'd', faq: faq({ published: false }) });
    expect(await row('faqs', { id: 'd' })).toMatchObject({ status: 'draft' });
    await call(saveFaq, admin, { id: 'd', faq: faq({ audience: ['staff'], questionVariants: ['venue location'] }) });
    await call(saveFaq, admin, { id: 'd', faq: faq({ answer: 'Updated wording only.' }) });
    expect(await row('faqs', { id: 'd' })).toMatchObject({ audience: ['staff'], questionVariants: ['venue location'] });
  });

  it('refuses time-sensitive answers without a validity date', async () => {
    await expectError(call(saveFaq, admin, { id: 't', faq: faq({ timeSensitive: true }) }), 'invalid-argument');
  });

  it('clients can no longer write FAQs or event information directly', async () => {
    const denied = (text: string) =>
      expect(asClient(testPg(), admin.uid, (sql) => sql.query(text))).rejects.toThrow(/permission denied|row-level/);
    await denied(`insert into public.faqs (id, question, answer) values ('x', 'Direct question?', 'No')`);
    await denied(
      `insert into public.event_info (id, name, organiser, host, start_date, end_date, welcome_dinner_date, timezone)
       values ('other-event', 'Event name', 'o', 'h', 'a', 'b', 'c', 'tz')`,
    );
  });

  it('a published FAQ is shown only to its audiences', async () => {
    await call(saveFaq, admin, { id: 'staff-only', faq: faq({ audience: ['staff'] }) });
    await call(saveFaq, admin, { id: 'everyone', faq: faq() });
    const ids = (user: TestUser | null) =>
      asClient(testPg(), user?.uid ?? null, (sql) =>
        sql.query<{ id: string }>(`select id from public.faqs order by id`),
      ).then((r) => r.map((x) => x.id));
    expect(await ids(null)).toEqual(['everyone']);
    expect(await ids(visitor)).toEqual(['everyone']);
    expect(await ids(lead)).toEqual(['everyone', 'staff-only']);
  });
});

describe('updateEventInfo (R-03)', () => {
  it('stores the safety route and keeps it when a form does not send it', async () => {
    await expectError(call(updateEventInfo, lead, {}), 'permission-denied');
    await call(updateEventInfo, admin, {
      summary: 'Summary',
      helpdeskContacts: [{ label: 'Helpdesk', phone: '+91 90000 00000', hours: '9:00–18:00 IST' }],
      safetyRoute: 'Go to the nearest volunteer.',
      emergencyGuidance: 'Call 112.',
    });
    await call(updateEventInfo, admin, { summary: 'New summary' });
    expect(await row('event_info', { id: EVENT.id })).toMatchObject({
      summary: 'New summary',
      name: EVENT.name,
      safetyRoute: { en: 'Go to the nearest volunteer.' },
      emergencyGuidance: { en: 'Call 112.' },
      helpdeskContacts: [],
    });
    await call(updateEventInfo, admin, { summary: 'S', safetyRoute: '' });
    expect(await row('event_info', { id: EVENT.id })).toMatchObject({ safetyRoute: {} });
  });
});

describe('Help Desk items (R-02)', () => {
  const template = { kind: 'template', intent: 'greeting', text: 'Hello from the AI Help Desk.', published: true };

  it('saves, withdraws and keeps one published template per key', async () => {
    await call(saveHelpdeskItem, admin, { id: 'greet-1', item: template });
    await expectError(call(saveHelpdeskItem, admin, { id: 'greet-2', item: template }), 'failed-precondition');
    await expectError(
      call(saveHelpdeskItem, admin, { id: 'bad', item: { ...template, intent: 'made_up_key' } }),
      'invalid-argument',
    );
    await expectError(
      call(saveHelpdeskItem, admin, {
        id: 'q',
        item: { kind: 'quick_prompt', intent: 'x.y', text: 'Hi', requiresLookup: 'pass.available' },
      }),
      'invalid-argument',
    );
    await call(withdrawHelpdeskItem, admin, { id: 'greet-1', reason: 'Rewording' });
    expect(await row('helpdesk_answers', { id: 'greet-1' })).toMatchObject({ status: 'withdrawn', version: 2 });
    await call(saveHelpdeskItem, admin, { id: 'greet-2', item: template });
  });

  it('only Super Admin reads the table directly', async () => {
    await call(saveHelpdeskItem, admin, { id: 'greet-1', item: template });
    const count = (user: TestUser) =>
      asClient(testPg(), user.uid, (sql) => sql.query(`select 1 from public.helpdesk_answers`)).then((r) => r.length);
    expect(await count(admin)).toBe(1);
    expect(await count(visitor)).toBe(0);
    await expect(asClient(testPg(), null, (sql) => sql.query(`select 1 from public.helpdesk_answers`))).rejects.toThrow(
      /permission denied/,
    );
  });
});

describe('pack builder (R-01, HDP-06 contract)', () => {
  it('publishing builds a signed file that matches the shared schema, hash and HMAC', async () => {
    configure();
    await call(saveFaq, admin, { id: 'venue', faq: faq({ questionVariants: ['venue location'] }) });
    await call(saveFaq, admin, { id: 'draft', faq: faq({ question: 'A draft question?', published: false }) });
    await call(saveHelpdeskItem, admin, {
      id: 'reg-status',
      item: {
        kind: 'answer',
        intent: 'registration.status',
        text: 'Your status is {status}.',
        audience: ['attendee'],
        requiresLookup: 'registration.status',
        published: true,
      },
    });

    expect([...files.keys()]).toEqual([`${EVENT.id}/v1.json`, `${EVENT.id}/v2.json`]);
    const raw = files.get(`${EVENT.id}/v2.json`)!;
    const pack = packEnvelope.parse(JSON.parse(raw));
    expect(pack).toMatchObject({
      contractVersion: '1.0.0',
      eventId: EVENT.id,
      packVersion: 2,
      previousPackVersion: 1,
      publishedBy: 'role:super_admin',
    });

    // contentHash covers the exact body bytes; hmac covers event, version and hash.
    const bodyJson = raw.slice(raw.indexOf('"body":') + 7, -1);
    expect(pack.contentHash).toBe(`sha256:${await sha256Hex(bodyJson)}`);
    expect(pack.sizeBytes).toBe(new TextEncoder().encode(bodyJson).length);
    expect(pack.hmac).toBe(
      `hmac-sha256:${await hmacSha256Hex(SECRET, packSigningInput(EVENT.id, 2, pack.contentHash))}`,
    );
    expect(pack.hmac).not.toBe(
      `hmac-sha256:${await hmacSha256Hex('wrong', packSigningInput(EVENT.id, 2, pack.contentHash))}`,
    );

    // Only published content; the draft FAQ is not there.
    expect(pack.body.answers.map((a) => a.answerId)).toEqual(['faq_venue', 'reg-status']);
    expect(pack.body.answers[0]!.questions.en).toEqual(['Where is the event held?', 'venue location']);
    expect(pack.body.answers[1]).toMatchObject({ requiresLookup: 'registration.status', audience: ['attendee'] });
    expect(JSON.stringify(pack)).not.toContain('A draft question?');
    expect(pack.body.features).toMatchObject({ aiStepEnabled: false, personalLookupsWhatsApp: false });
    expect(pack.body.searchIndex.terms.venue).toEqual([0]);

    const releases = await testPg().query<{ pack_version: number; status: string; path: string }>(
      `select pack_version, status, path from helpdesk.pack_releases order by pack_version`,
    );
    expect(releases.rows).toEqual([
      { pack_version: 1, status: 'ready', path: `${EVENT.id}/v1.json` },
      { pack_version: 2, status: 'ready', path: `${EVENT.id}/v2.json` },
    ]);
    // The Help Desk reads a byte-identical copy from helpdesk.pack_files.
    const copy = await testPg().query<{ body: string }>(
      `select body from helpdesk.pack_files where event_id = $1 and pack_version = 2`,
      [EVENT.id],
    );
    expect(copy.rows[0]!.body).toBe(raw);
  });

  it('every content publish rebuilds: schedule, announcements and event information too', async () => {
    configure();
    await call(updateEventInfo, admin, { summary: 'The event summary.' });
    expect(latestPack().body.content.map((c) => c.id)).toEqual(['event.summary']);
    await db().query(
      `insert into public.announcement_drafts (id, title, body, audience_roles, priority, updated_by)
       values ('a1', 'Gates open', 'Gates open at 9.', '{visitor}', 'normal', $1)`,
      [admin.uid],
    );
    const { publishAnnouncement } = await import('../src/content/announcements');
    await call(publishAnnouncement, admin, { draftId: 'a1' });
    expect(latestPack().body.announcements.map((a) => a.id)).toEqual(['a1']);
    expect(files.size).toBe(2);

    // Venues go through the api now too (saveVenue), audited and in the pack once published.
    const { saveVenue } = await import('../src/content/venues');
    const hall = { name: 'Main Hall', isConfirmed: true, published: true };
    await expectError(call(saveVenue, lead, { id: 'hall-a', venue: hall }), 'permission-denied');
    await call(saveVenue, admin, { id: 'hall-a', venue: { ...hall, published: false } });
    expect(latestPack().body.venues).toEqual([]);
    await call(saveVenue, admin, { id: 'hall-a', venue: hall });
    expect(latestPack().body.venues).toMatchObject([{ id: 'hall-a', name: 'Main Hall', isConfirmed: true }]);
    expect(await auditEntries('venue.saved', 'hall-a')).toHaveLength(2);
  });

  it('a production pack needs contacts, the safety route and all wording; the publish itself still succeeds', async () => {
    configure(true);
    await call(saveFaq, admin, { id: 'venue', faq: faq() });
    expect(files.size).toBe(0);
    expect(await failures()).toEqual([{ code: 'PACK_RULES_FAILED', stage: 'PACK_BUILD' }]);
    // Organisers write every fixed wording (HDP-06 "templates"); publishes keep failing until all exist.
    for (const key of HELPDESK_TEMPLATE_KEYS) {
      await call(saveHelpdeskItem, admin, {
        id: `t-${key}`,
        item: { kind: 'template', intent: key, text: `Wording for ${key}.`, published: true },
      });
    }
    expect(files.size).toBe(0);
    await call(updateEventInfo, admin, {
      summary: 'S',
      helpdeskContacts: [{ label: 'Helpdesk', phone: '+91 90000 00000' }],
      safetyRoute: 'Find the nearest volunteer in a yellow vest.',
      emergencyGuidance: 'Call 112.',
    });
    expect(latestPack().body.contacts).toMatchObject({
      safetyRoute: { en: 'Find the nearest volunteer in a yellow vest.' },
      support: [{ label: 'Helpdesk', languages: ['en'] }],
    });
    expect(latestPack().body.branding.greeting).toEqual({ en: 'Wording for greeting.' });
    expect(latestPack().body.templates.refusal).toEqual({ en: 'Wording for refusal.' });
  });

  it('without configuration, or when the write keeps failing, the failure is recorded and nothing is released', async () => {
    expect(await call(saveFaq, admin, { id: 'venue', faq: faq() })).toMatchObject({ version: 1 });
    configure(false, { put: async () => Promise.reject(new Error('storage down')) });
    await call(saveFaq, admin, { id: 'venue', faq: faq({ answer: 'Changed.' }) });
    // The automatic refresh retries a write failure once, with a new version.
    expect((await failures()).map((f) => f.code)).toEqual([
      'PACK_NOT_CONFIGURED',
      'PACK_WRITE_FAILED',
      'PACK_WRITE_FAILED',
    ]);
    expect((await testPg().query(`select 1 from helpdesk.pack_releases`)).rows).toEqual([]);
  });

  describe('failed writes and retries (phase 3 review, item 3)', () => {
    const releases = () =>
      testPg()
        .query<{ pack_version: number }>(`select pack_version from helpdesk.pack_releases order by pack_version`)
        .then((r) => r.rows.map((x) => x.pack_version));
    const copies = () =>
      testPg()
        .query<{ pack_version: number }>(`select pack_version from helpdesk.pack_files order by pack_version`)
        .then((r) => r.rows.map((x) => x.pack_version));
    /** Makes the next N inserts into helpdesk.pack_files fail, after the Storage upload succeeded. */
    const failNextRecords = async (n: number) => {
      await testPg().exec(`
        drop table if exists public.test_fail_budget;
        create table public.test_fail_budget (n int);
        insert into public.test_fail_budget values (${n});
        create or replace function public.test_fail_pack_file() returns trigger language plpgsql as $$
        begin
          -- A sequence survives the rollback, so the budget counts attempts, not commits.
          if nextval('public.test_fail_seq') <= (select n from public.test_fail_budget) then
            raise exception 'simulated database failure';
          end if;
          return new;
        end $$;
        drop sequence if exists public.test_fail_seq;
        create sequence public.test_fail_seq;
        drop trigger if exists test_fail_pack_file on helpdesk.pack_files;
        create trigger test_fail_pack_file before insert on helpdesk.pack_files
          for each row execute function public.test_fail_pack_file();
      `);
    };
    afterEach(async () => {
      await testPg().exec(`
        drop trigger if exists test_fail_pack_file on helpdesk.pack_files;
        drop function if exists public.test_fail_pack_file();
        drop sequence if exists public.test_fail_seq;
        drop table if exists public.test_fail_budget;
      `);
    });

    it('Storage succeeds but the database fails: no release, no copy; the retry uses a new version', async () => {
      configure();
      await failNextRecords(1);
      await call(saveFaq, admin, { id: 'venue', faq: faq() });
      // v1 was uploaded, its database record failed and rolled back; the automatic retry wrote v2.
      expect([...files.keys()]).toEqual([`${EVENT.id}/v1.json`, `${EVENT.id}/v2.json`]);
      expect(await releases()).toEqual([2]);
      expect(await copies()).toEqual([2]);
      expect((await failures()).map((f) => f.code)).toEqual(['PACK_WRITE_FAILED']);
      expect(latestPack().packVersion).toBe(2);
      expect(latestPack().previousPackVersion).toBeNull();
    });

    it('when the retry also fails, the next publish still succeeds without deleting any file', async () => {
      configure();
      await failNextRecords(2);
      await call(saveFaq, admin, { id: 'venue', faq: faq() });
      expect(await releases()).toEqual([]);
      expect(files.size).toBe(2); // v1 and v2 are orphans nobody references
      await call(saveFaq, admin, { id: 'venue', faq: faq({ answer: 'Second publish.' }) });
      expect(await releases()).toEqual([3]);
      expect([...files.keys()]).toContain(`${EVENT.id}/v3.json`);
      expect(latestPack().body.answers[0]!.answer.en).toBe('Second publish.');
    });

    it('a transient Storage failure is retried once with a new path', async () => {
      let calls = 0;
      configure(false, {
        put: async (path, body) => {
          if (++calls === 1) throw new Error('timeout');
          files.set(path, body);
        },
      });
      await call(saveFaq, admin, { id: 'venue', faq: faq() });
      expect(await releases()).toEqual([2]);
      expect([...files.keys()]).toEqual([`${EVENT.id}/v2.json`]);
    });

    it('version numbers only increase, also after gaps, and the last release is the previous version', async () => {
      configure();
      await call(saveFaq, admin, { id: 'venue', faq: faq() });
      await failNextRecords(2);
      await call(saveFaq, admin, { id: 'venue', faq: faq({ answer: 'Two.' }) });
      await call(saveFaq, admin, { id: 'venue', faq: faq({ answer: 'Three.' }) });
      expect(await releases()).toEqual([1, 4]);
      expect(latestPack()).toMatchObject({ packVersion: 4, previousPackVersion: 1 });
    });

    it('overlapping builds get distinct versions in the order of their content snapshots', async () => {
      configure();
      const results = await Promise.all([
        buildHelpdeskPack('super_admin', EVENT.id),
        buildHelpdeskPack('super_admin', EVENT.id),
      ]);
      expect(results.map((r) => r.ok)).toEqual([true, true]);
      expect(await releases()).toEqual([1, 2]);
    });
  });

  it('refuses a file over 2 MB', async () => {
    configure();
    const long = 'x'.repeat(1990);
    await db().query(
      `insert into public.faqs (id, question, answer, published, status, version)
       select 'big-' || g, 'Question number ' || g || '?', $1, true, 'published', 1 from generate_series(1, 1100) g`,
      [long],
    );
    expect(await buildHelpdeskPack('super_admin', EVENT.id)).toMatchObject({ ok: false, code: 'PACK_TOO_LARGE' });
    expect(files.size).toBe(0);
  });

  it('a pack sized like Startup Jathara stays well under 2 MB', async () => {
    configure();
    await db().query(
      `insert into public.faqs (id, question, answer, published, status, version, question_variants)
       select 'faq-' || g, 'Question number ' || g || ' about the event?', repeat('Answer text. ', 60), true,
              'published', 1, array['variant one ' || g, 'variant two ' || g]
       from generate_series(1, 200) g`,
    );
    const result = await buildHelpdeskPack('super_admin', EVENT.id);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.sizeBytes).toBeLessThan(PACK_MAX_BYTES / 2);
  });

  it('the rebuild operation is Super Admin only and audited', async () => {
    configure();
    await expectError(call(rebuildHelpdeskPack, lead, { reason: 'Refresh' }), 'permission-denied');
    expect(await call(rebuildHelpdeskPack, admin, { reason: 'Refresh' })).toMatchObject({ packVersion: 1 });
    setHelpdeskPackConfig(null);
    await expectError(call(rebuildHelpdeskPack, admin, { reason: 'Refresh' }), 'failed-precondition');
    expect((await auditEntries('helpdesk.pack_rebuilt')).map((a) => a.result)).toEqual(['success', 'error']);
  });
});

describe('helpdesk_api.lookup (R-04)', () => {
  const lookup = (user: TestUser | null, kind: string, eventId: string = EVENT.id) =>
    asClient(testPg(), user?.uid ?? null, (sql) =>
      sql.query<{ r: { status: string; fields: Record<string, unknown> } }>(`select helpdesk_api.lookup($1, $2) as r`, [
        kind,
        eventId,
      ]),
    ).then((r) => r[0]!.r);

  beforeEach(async () => {
    for (const [owner, ref] of [
      [visitor, 'SJ-0001'],
      [suspended, 'SJ-0003'],
    ] as const) {
      await db().query(
        `insert into public.registrations (reference_code, source_system, source_record_id, owner_uid, full_name,
           full_name_lower, category, status, created_by)
         values ($1, 'test', $1, $2::uuid, 'Name', 'name', 'delegate', 'approved', 'test')`,
        [ref, owner.uid],
      );
    }
    await db().query(
      `insert into public.registration_passes (registration_id, token, token_hash)
       select id, 'secret-token', 'hash' from public.registrations where reference_code = 'SJ-0001'`,
    );
  });

  it('returns the caller’s own allow-listed fields', async () => {
    expect(await lookup(visitor, 'registration.status')).toMatchObject({
      status: 'ok',
      fields: { status: 'approved', referenceCode: 'SJ-0001', checkInStatus: 'not_checked_in' },
    });
    const pass = await lookup(visitor, 'pass.available');
    expect(pass).toMatchObject({ status: 'ok', fields: { available: true } });
    expect(JSON.stringify(pass)).not.toContain('secret-token');
  });

  it('"no record", "not permitted", suspended, other events and unknown kinds all look the same', async () => {
    const denied = { status: 'not_permitted', fields: {} };
    expect(await lookup(visitor2, 'registration.status')).toMatchObject(denied);
    expect(await lookup(suspended, 'registration.status')).toMatchObject(denied);
    expect(await lookup(visitor, 'registration.status', 'another-event')).toMatchObject(denied);
    expect(await lookup(visitor, 'volunteer.assigned')).toMatchObject(denied);
    expect(await lookup(visitor, 'registrations.all')).toMatchObject(denied);
  });

  it('lists only the caller’s own help requests', async () => {
    await call(createAssistanceRequest, visitor2, { operationId: opId('a'), description: 'Need directions please' });
    expect(await lookup(visitor, 'assistance.list')).toMatchObject({ status: 'ok', fields: { requests: [] } });
    expect(await lookup(visitor2, 'assistance.list')).toMatchObject({
      status: 'ok',
      fields: { requests: [{ category: 'general', status: 'open' }] },
    });
  });

  it('is not callable signed out', async () => {
    await expect(lookup(null, 'registration.status')).rejects.toThrow(/permission denied/);
  });
});

describe('help-request origin (R-05)', () => {
  it('records source, channel and event; the app is the default', async () => {
    await call(createAssistanceRequest, visitor, { operationId: opId('b'), description: 'Where is hall A?' });
    await call(createAssistanceRequest, visitor2, {
      operationId: opId('c'),
      description: 'Where is hall B?',
      source: 'helpdesk',
      channel: 'app',
    });
    const all = await rows<{ requesterUid: string; source: string; channel: string; eventId: string }>(
      'assistance_requests',
    );
    expect(all.find((r) => r.requesterUid === visitor.uid)).toMatchObject({
      source: 'app',
      channel: 'app',
      eventId: EVENT.id,
    });
    expect(all.find((r) => r.requesterUid === visitor2.uid)).toMatchObject({ source: 'helpdesk' });
    await expectError(
      call(createAssistanceRequest, visitor, { operationId: opId('d'), description: 'Bad source', source: 'website' }),
      'invalid-argument',
    );
  });
});
