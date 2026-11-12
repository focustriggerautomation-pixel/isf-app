/**
 * R-07: events in the database. Exit criterion (HDP-31 phase 5): a second test event can be
 * created and published with no code change. One event is current (owner decision, 7 Nov 2026).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fromIst } from '@isf/shared';
import { db } from '../src/core/db';
import { setHelpdeskPackConfig, type PackStore } from '../src/core/helpdeskPackConfig';
import { createAssistanceRequest } from '../src/assignments';
import { publishAnnouncement, publishSession, saveFaq, saveVenue, updateEventInfo } from '../src/content';
import { createEvent, setCurrentEvent, setWorkingEvent, updateEvent } from '../src/events';
import { testPg } from './support/setup';
import { asClient } from './support/testDb';
import {
  auditEntries,
  call,
  createUser,
  expectError,
  opId,
  outbox,
  row,
  seedTeams,
  TEST_EVENT,
  uid,
  type TestUser,
} from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };

const NEXT = {
  id: 'isf-summit-2027',
  name: 'ISF Summit 2027',
  organiser: 'International Startup Foundation (ISF)',
  host: 'Test Campus',
  scheduleFrom: '2027-03-10',
  startDate: '2027-03-10',
  endDate: '2027-03-11',
};

let files: Map<string, string>;
const store = (): PackStore => ({
  async put(path, body) {
    files.set(path, body);
  },
});

const seen = (user: TestUser | null, text: string) =>
  asClient(testPg(), user?.uid ?? null, (sql) => sql.query<{ id: string }>(text)).then((r) => r.map((x) => x.id));
const faq = { question: 'Where is it held?', answer: 'At the test campus.', order: 1, published: true };

beforeEach(async () => {
  files = new Map();
  setHelpdeskPackConfig({ store: store(), secret: 'secret', production: false });
  await seedTeams();
  for (const u of [admin, visitor, lead]) await createUser(u);
  await call(saveFaq, admin, { id: 'current-faq', faq });
});
afterEach(() => setHelpdeskPackConfig(null));

describe('event management (R-07)', () => {
  it('only Super Admin creates or changes events; drafts are invisible to others', async () => {
    await expectError(call(createEvent, lead, NEXT), 'permission-denied');
    await call(createEvent, admin, NEXT);
    expect(await seen(visitor, `select id from public.events order by id`)).toEqual([TEST_EVENT.id]);
    expect(await seen(admin, `select id from public.events order by id`)).toEqual([NEXT.id, TEST_EVENT.id]);
    expect(await row('event_info', { id: NEXT.id })).toMatchObject({ name: NEXT.name, startDate: '2027-03-10' });
    await expectError(call(createEvent, admin, NEXT), 'failed-precondition');
    await expectError(
      call(createEvent, admin, { ...NEXT, id: 'bad-dates', startDate: '2027-03-12', endDate: '2027-03-11' }),
      'invalid-argument',
    );
    expect(await auditEntries('event.created', NEXT.id)).toHaveLength(1);
  });

  it('a second event is created by cloning, filled and published, then made current, with no code change', async () => {
    await call(updateEventInfo, admin, { summary: 'Current event summary', safetyRoute: 'Go to the desk.' });
    const created = await call(createEvent, admin, { ...NEXT, cloneFrom: TEST_EVENT.id });
    expect(created.cloned).toMatchObject({ faqs: 1 });
    // Cloned content comes back as drafts (HDP-15) and the event facts are the new event's.
    expect(await row('faqs', { eventId: NEXT.id })).toMatchObject({ published: false, status: 'draft' });
    expect(await row('event_info', { id: NEXT.id })).toMatchObject({
      name: NEXT.name,
      summary: 'Current event summary',
      safetyRoute: { en: 'Go to the desk.' },
    });

    // Super Admin edits the next event while the public keeps seeing the current one.
    await call(setWorkingEvent, admin, { id: NEXT.id });
    await call(saveFaq, admin, { id: 'next-faq', faq: { ...faq, answer: 'At the 2027 campus.' } });
    await call(saveVenue, admin, { id: 'hall-2027', venue: { name: 'Hall 2027', isConfirmed: true, published: true } });
    await db().query(
      `insert into public.session_drafts (id, title, description, start_at, end_at, venue_id, updated_by)
       values ('keynote-2027', 'Keynote', '', $1::timestamptz, $2::timestamptz, 'hall-2027', $3::uuid)`,
      [fromIst(2027, 3, 10, 10, 0).toISOString(), fromIst(2027, 3, 10, 11, 0).toISOString(), admin.uid],
    );
    await call(publishSession, admin, { draftId: 'keynote-2027' });
    expect(await row('sessions', { id: 'keynote-2027' })).toMatchObject({ eventId: NEXT.id });
    expect(await seen(visitor, `select id from public.faqs order by id`)).toEqual(['current-faq']);
    expect(await seen(visitor, `select id from public.sessions`)).toEqual([]);
    expect(await seen(admin, `select id from public.sessions`)).toEqual(['keynote-2027']);
    expect(await seen(admin, `select id from public.faqs order by id`)).toContain('next-faq');

    // A pack is built for the next event too.
    expect([...files.keys()].some((p) => p.startsWith(`${NEXT.id}/`))).toBe(true);

    // Not current until published.
    await expectError(call(setCurrentEvent, admin, { id: NEXT.id, reason: 'Switch over' }), 'failed-precondition');
    await call(updateEvent, admin, { ...NEXT, status: 'published' });
    await call(setCurrentEvent, admin, { id: NEXT.id, reason: 'Switch over' });
    expect(await seen(visitor, `select id from public.faqs order by id`)).toEqual(['next-faq']);
    expect(await seen(visitor, `select id from public.sessions`)).toEqual(['keynote-2027']);
    expect(await seen(null, `select id from public.event_info`)).toEqual([NEXT.id]);
    expect(await auditEntries('event.made_current', NEXT.id)).toHaveLength(1);
  });

  it("publish checks use the event's own dates", async () => {
    await call(createEvent, admin, NEXT);
    await call(setWorkingEvent, admin, { id: NEXT.id });
    await call(saveVenue, admin, { id: 'hall-2027', venue: { name: 'Hall 2027', isConfirmed: true, published: true } });
    // 18 Dec 2026 is inside the current event but outside the next one.
    await db().query(
      `insert into public.session_drafts (id, title, description, start_at, end_at, venue_id, updated_by)
       values ('wrong-day', 'Talk', '', $1::timestamptz, $2::timestamptz, 'hall-2027', $3::uuid)`,
      [fromIst(2026, 12, 18, 10, 0).toISOString(), fromIst(2026, 12, 18, 11, 0).toISOString(), admin.uid],
    );
    await expectError(call(publishSession, admin, { draftId: 'wrong-day' }), 'invalid-argument', /10 Mar 2027/);
  });

  it('announcements for an event that is not current notify nobody', async () => {
    await call(createEvent, admin, NEXT);
    await call(setWorkingEvent, admin, { id: NEXT.id });
    await db().query(
      `insert into public.announcement_drafts (id, title, body, audience_roles, priority, updated_by)
       values ('a1', 'Next year', 'Save the date.', '{visitor}', 'important', $1::uuid)`,
      [admin.uid],
    );
    await call(publishAnnouncement, admin, { draftId: 'a1' });
    expect(await row('announcements', { id: 'a1' })).toMatchObject({ eventId: NEXT.id });
    expect(await outbox('announcement')).toEqual([]);
  });

  it('the current event cannot be un-published; going back to the current event is one call', async () => {
    await expectError(
      call(updateEvent, admin, {
        id: TEST_EVENT.id,
        name: TEST_EVENT.name,
        organiser: 'ISF',
        host: 'GIET',
        scheduleFrom: '2026-12-17',
        startDate: '2026-12-18',
        endDate: '2026-12-20',
        status: 'archived',
      }),
      'failed-precondition',
    );
    await call(createEvent, admin, NEXT);
    await call(setWorkingEvent, admin, { id: NEXT.id });
    await call(setWorkingEvent, admin, { id: null });
    expect(await seen(admin, `select id from public.event_info`)).toEqual([TEST_EVENT.id]);
  });

  it('help requests belong to the current event; the Help Desk sees only the current event id', async () => {
    const { requestId } = await call(createAssistanceRequest, visitor, {
      operationId: opId('help'),
      description: 'I lost my badge',
      category: 'general',
    });
    expect(await row('assistance_requests', { id: requestId })).toMatchObject({ eventId: TEST_EVENT.id });
    const r = await testPg().transaction(async (tx) => {
      await tx.query(`select set_config('role', 'helpdesk_service', true)`);
      return (await tx.query<{ id: string }>(`select helpdesk.current_event_id() as id`)).rows[0]!.id;
    });
    expect(r).toBe(TEST_EVENT.id);
  });
});
