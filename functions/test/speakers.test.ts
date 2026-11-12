/**
 * Session kind and audience, speakers and their session links (redesign Plan 1):
 * the schema against the real migrations, and who may read what (RLS).
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { saveSpeaker, setSessionSpeakers, withdrawSpeaker } from '../src/content';
import { db, type Sql } from '../src/core/db';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import { auditEntries, call, createUser, expectError, row, rows, TEST_EVENT, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };

const as = <T>(user: TestUser | null, work: (sql: Sql) => Promise<T>) => asClient(testPg(), user?.uid ?? null, work);
const visible = (user: TestUser | null, table: string) =>
  as(user, (sql) => sql.query(`select * from public.${table}`)).then((r) => r.length);

async function session(id: string, status: 'published' | 'withdrawn' = 'published') {
  await db().query(
    `insert into public.sessions (id, title, description, start_at, end_at, publication_status, version, event_id,
       published_at, published_by)
     values ($1, 'Roundtable', '', '2026-12-18T06:00:00Z', '2026-12-18T07:30:00Z', $2, 1, $3, now(), $4)`,
    [id, status, TEST_EVENT.id, admin.uid],
  );
}

async function speaker(id: string, status: 'draft' | 'published' | 'withdrawn', eventId: string = TEST_EVENT.id) {
  await db().query(`insert into public.speakers (id, event_id, name, publication_status) values ($1, $2, $3, $4)`, [
    id,
    eventId,
    `Speaker ${id}`,
    status,
  ]);
}

async function link(sessionId: string, speakerId: string, role = 'panelist') {
  await db().query(`insert into public.session_speakers (session_id, speaker_id, role) values ($1, $2, $3)`, [
    sessionId,
    speakerId,
    role,
  ]);
}

beforeEach(async () => {
  await createUser(admin);
  await createUser(visitor);
  await createUser(lead);
});

const renu = { id: 'renu-john', name: 'Dr Renu John', title: 'Professor', organisation: 'IIT Hyderabad' };
const linksOf = (sessionId: string) =>
  rows<{ speakerId: string; role: string; sortOrder: number }>('session_speakers', { sessionId }, 'sortOrder');

describe('speaker functions', () => {
  it('only Super Admin may save, withdraw or link speakers', async () => {
    await session('s1');
    await expectError(call(saveSpeaker, lead, { speaker: renu }), 'permission-denied');
    await expectError(
      call(withdrawSpeaker, lead, { speakerId: 'renu-john', reason: 'not coming' }),
      'permission-denied',
    );
    await expectError(call(setSessionSpeakers, visitor, { sessionId: 's1', speakers: [] }), 'permission-denied');
  });

  it('saves a speaker as a draft in the current event and audits it', async () => {
    expect(await call(saveSpeaker, admin, { speaker: renu })).toEqual({ id: 'renu-john', version: 1 });
    expect(await row('speakers', { id: 'renu-john' })).toMatchObject({
      name: 'Dr Renu John',
      organisation: 'IIT Hyderabad',
      publicationStatus: 'draft',
      eventId: TEST_EVENT.id,
      userId: null,
      version: 1,
    });
    expect(await auditEntries('speaker.saved', 'renu-john')).toHaveLength(1);
  });

  it('saving again updates the speaker and bumps the version', async () => {
    await call(saveSpeaker, admin, { speaker: renu });
    const res = await call(saveSpeaker, admin, { speaker: { ...renu, title: 'Dean', published: true } });
    expect(res).toEqual({ id: 'renu-john', version: 2 });
    expect(await row('speakers', { id: 'renu-john' })).toMatchObject({ title: 'Dean', publicationStatus: 'published' });
  });

  it('links a speaker account only to an existing person', async () => {
    await expectError(
      call(saveSpeaker, admin, { speaker: { ...renu, userId: '00000000-0000-4000-8000-0000000000ff' } }),
      'invalid-argument',
    );
    await call(saveSpeaker, admin, { speaker: { ...renu, userId: visitor.uid } });
    expect(await row('speakers', { id: 'renu-john' })).toMatchObject({ userId: visitor.uid });
  });

  it('withdraws with a reason; withdrawn speakers disappear for visitors', async () => {
    await call(saveSpeaker, admin, { speaker: { ...renu, published: true } });
    await call(withdrawSpeaker, admin, { speakerId: 'renu-john', reason: 'Travel cancelled' });
    expect(await row('speakers', { id: 'renu-john' })).toMatchObject({ publicationStatus: 'withdrawn' });
    expect(await visible(visitor, 'speakers')).toBe(0);
    expect((await auditEntries('speaker.withdrawn', 'renu-john'))[0]?.details).toMatchObject({
      reason: 'Travel cancelled',
    });
    await expectError(call(withdrawSpeaker, admin, { speakerId: 'nobody', reason: 'Travel cancelled' }), 'not-found');
  });

  it('replaces a session speaker list in order', async () => {
    await session('s1');
    await call(saveSpeaker, admin, { speaker: renu });
    await call(saveSpeaker, admin, { speaker: { id: 'vikrant', name: 'Vikrant Varshney' } });
    await call(setSessionSpeakers, admin, {
      sessionId: 's1',
      speakers: [
        { speakerId: 'renu-john', role: 'moderator', sortOrder: 0 },
        { speakerId: 'vikrant', role: 'panelist', sortOrder: 1 },
      ],
    });
    expect(await linksOf('s1')).toMatchObject([
      { speakerId: 'renu-john', role: 'moderator', sortOrder: 0 },
      { speakerId: 'vikrant', role: 'panelist', sortOrder: 1 },
    ]);
    await call(setSessionSpeakers, admin, {
      sessionId: 's1',
      speakers: [{ speakerId: 'vikrant', role: 'moderator', sortOrder: 0 }],
    });
    expect(await linksOf('s1')).toMatchObject([{ speakerId: 'vikrant', role: 'moderator' }]);
    expect((await auditEntries('session.speakers_set', 's1')).map((a) => a.details.count)).toEqual([2, 1]);
  });

  it('rejects an unknown speaker and keeps the old list', async () => {
    await session('s1');
    await call(saveSpeaker, admin, { speaker: renu });
    await call(setSessionSpeakers, admin, {
      sessionId: 's1',
      speakers: [{ speakerId: 'renu-john', role: 'moderator', sortOrder: 0 }],
    });
    await expectError(
      call(setSessionSpeakers, admin, {
        sessionId: 's1',
        speakers: [{ speakerId: 'ghost', role: 'panelist', sortOrder: 0 }],
      }),
      'invalid-argument',
    );
    expect(await linksOf('s1')).toHaveLength(1);
  });

  it('rejects linking to a withdrawn or unknown session', async () => {
    await session('gone', 'withdrawn');
    await call(saveSpeaker, admin, { speaker: renu });
    const speakers = [{ speakerId: 'renu-john', role: 'speaker', sortOrder: 0 }];
    await expectError(call(setSessionSpeakers, admin, { sessionId: 'gone', speakers }), 'failed-precondition');
    await expectError(call(setSessionSpeakers, admin, { sessionId: 'nowhere', speakers }), 'not-found');
  });

  it('an empty list clears the session', async () => {
    await session('s1');
    await call(saveSpeaker, admin, { speaker: renu });
    await call(setSessionSpeakers, admin, {
      sessionId: 's1',
      speakers: [{ speakerId: 'renu-john', role: 'speaker', sortOrder: 0 }],
    });
    await call(setSessionSpeakers, admin, { sessionId: 's1', speakers: [] });
    expect(await linksOf('s1')).toHaveLength(0);
  });
});

describe('session kind and audience columns', () => {
  it('old-style draft inserts still work', async () => {
    await db().query(
      `insert into public.session_drafts (id, title, description, start_at, end_at, updated_by)
       values ('d1', 'Old', '', now(), now() + interval '1 hour', $1::uuid)`,
      [admin.uid],
    );
    expect(await row('session_drafts', { id: 'd1' })).toMatchObject({ kind: null, audienceCategories: [] });
  });

  it('old-style session rows get the defaults', async () => {
    await session('s1');
    expect(await row('sessions', { id: 's1' })).toMatchObject({ kind: null, audienceCategories: [] });
  });

  it('rejects an unknown kind and an unknown audience at the database', async () => {
    await session('s1');
    await expect(db().query(`update public.sessions set kind = 'party' where id = 's1'`)).rejects.toThrow(/check/);
    await expect(
      db().query(`update public.sessions set audience_categories = '{vip}' where id = 's1'`),
    ).rejects.toThrow(/check/);
    await db().query(`update public.sessions set kind = 'pitch', audience_categories = '{investor}' where id = 's1'`);
    expect(await row('sessions', { id: 's1' })).toMatchObject({ kind: 'pitch', audienceCategories: ['investor'] });
  });
});

describe('speakers: who sees what', () => {
  it('visitors see published speakers of the current event only', async () => {
    await db().query(
      `insert into public.events (id, name, organiser, host, schedule_from, start_date, end_date, status)
       values ('next-event', 'Next Jathara', 'ISF', 'GIET University', '2027-12-17', '2027-12-18', '2027-12-20', 'draft')`,
    );
    await speaker('a', 'published');
    await speaker('b', 'draft');
    await speaker('c', 'withdrawn');
    await speaker('d', 'published', 'next-event');
    expect(await visible(visitor, 'speakers')).toBe(1);
    expect(await visible(null, 'speakers')).toBe(1);
    expect(await visible(admin, 'speakers')).toBe(3);
  });

  it('a draft speaker linked to a published session stays hidden with its link', async () => {
    await session('s1');
    await speaker('a', 'published');
    await speaker('b', 'draft');
    await link('s1', 'a', 'moderator');
    await link('s1', 'b');
    expect(await visible(visitor, 'session_speakers')).toBe(1);
    expect(await visible(admin, 'session_speakers')).toBe(2);
  });

  it('links to a withdrawn session are hidden from visitors', async () => {
    await session('s1', 'withdrawn');
    await speaker('a', 'published');
    await link('s1', 'a');
    expect(await visible(visitor, 'session_speakers')).toBe(0);
  });

  it('nobody can write speakers or links directly', async () => {
    await session('s1');
    await speaker('a', 'published');
    const DENIED = /permission denied|row-level security/;
    await expect(
      as(admin, (sql) =>
        sql.query(`insert into public.speakers (id, event_id, name) values ('x', $1, 'X')`, [TEST_EVENT.id]),
      ),
    ).rejects.toThrow(DENIED);
    await expect(
      as(admin, (sql) =>
        sql.query(`insert into public.session_speakers (session_id, speaker_id, role) values ('s1', 'a', 'speaker')`),
      ),
    ).rejects.toThrow(DENIED);
  });

  it('rejects an unknown speaker role', async () => {
    await session('s1');
    await speaker('a', 'published');
    await expect(link('s1', 'a', 'host')).rejects.toThrow(/check/);
  });
});
