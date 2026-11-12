import { beforeEach, describe, expect, it } from 'vitest';
import { fromIst } from '@isf/shared';
import { db } from '../src/core/db';
import { publishAnnouncement, publishSession, withdrawAnnouncement, withdrawSession } from '../src/content';
import { auditEntries, call, count, createUser, expectError, outbox, row, rows, uid, type TestUser } from './helpers';

const admin: TestUser = { uid: uid('admin-1'), role: 'super_admin' };
const lead: TestUser = { uid: uid('lead-1'), role: 'lead' };
const visitor: TestUser = { uid: uid('visitor-1'), role: 'visitor' };
const volunteer: TestUser = { uid: uid('volunteer-1'), role: 'volunteer' };
const suspended: TestUser = { uid: uid('visitor-2'), role: 'visitor', status: 'suspended' };

async function venue(id: string, published: boolean) {
  await db().query(`insert into public.venues (id, name, published) values ($1, $2, $3)`, [
    id,
    `Hall ${id}`,
    published,
  ]);
}

/** Save a session draft the way the admin screen does (insert or replace). */
async function sessionDraft(
  id: string,
  over: { startAt?: Date; endAt?: Date; venueId?: string; title?: string; description?: string } = {},
) {
  const start = over.startAt ?? fromIst(2026, 12, 18, 10, 0);
  const end = over.endAt ?? new Date(start.getTime() + 3_600_000);
  await db().query(
    `insert into public.session_drafts (id, title, description, start_at, end_at, venue_id, updated_by)
     values ($1, $2, $3, $4::timestamptz, $5::timestamptz, $6, $7::uuid)
     on conflict (id) do update set title = excluded.title, description = excluded.description,
       start_at = excluded.start_at, end_at = excluded.end_at, venue_id = excluded.venue_id`,
    [
      id,
      over.title ?? 'Opening session',
      over.description ?? '',
      start.toISOString(),
      end.toISOString(),
      over.venueId ?? 'hall-a',
      admin.uid,
    ],
  );
}

async function announcementDraft(id: string, over: { priority?: string; audienceRoles?: string[] } = {}) {
  await db().query(
    `insert into public.announcement_drafts (id, title, body, audience_roles, priority, updated_by)
     values ($1, 'Registration desk opens', 'The desk opens at 8:00 on 18 December.', $2::text[], $3, $4::uuid)`,
    [id, over.audienceRoles ?? ['visitor'], over.priority ?? 'important', admin.uid],
  );
}

const historyOf = (table: 'session_history' | 'announcement_history', id: string) =>
  rows<{ version: number; action: string; snapshot: Record<string, unknown> }>(
    table,
    table === 'session_history' ? { sessionId: id } : { announcementId: id },
    'version',
  );

beforeEach(async () => {
  await Promise.all([admin, lead, visitor, volunteer, suspended].map(createUser));
  await venue('hall-a', true);
  await venue('hall-b', true);
  await venue('hall-hidden', false);
});

describe('schedule publishing (§15.1, §15.2)', () => {
  it('only Super Admin publishes; drafts become published sessions with history and audit', async () => {
    await sessionDraft('opening');
    await expectError(call(publishSession, lead, { draftId: 'opening' }), 'permission-denied');

    const res = await call(publishSession, admin, { draftId: 'opening' });
    expect(res).toEqual({ id: 'opening', version: 1 });
    const session = await row('sessions', { id: 'opening' });
    expect(session).toMatchObject({ publicationStatus: 'published', venueName: 'Hall hall-a', isTentative: true });
    expect(await count('session_drafts', { id: 'opening' })).toBe(0);
    expect((await historyOf('session_history', 'opening')).map((h) => h.action)).toEqual(['published']);
    expect(await auditEntries('session.published', 'opening')).toHaveLength(1);
    // A brand-new session is not a "change": nobody is notified.
    expect(await outbox('schedule_changed')).toHaveLength(0);
  });

  it('publishes kind and audience from the draft', async () => {
    await sessionDraft('pitches');
    await db().query(
      `update public.session_drafts set kind = 'pitch', audience_categories = '{investor}' where id = 'pitches'`,
    );
    await call(publishSession, admin, { draftId: 'pitches' });
    expect(await row('sessions', { id: 'pitches' })).toMatchObject({ kind: 'pitch', audienceCategories: ['investor'] });
    expect((await historyOf('session_history', 'pitches'))[0]?.snapshot).toMatchObject({
      kind: 'pitch',
      audienceCategories: ['investor'],
    });
  });

  it('a draft without kind or audience publishes as null and empty', async () => {
    await sessionDraft('plain');
    await call(publishSession, admin, { draftId: 'plain' });
    expect(await row('sessions', { id: 'plain' })).toMatchObject({ kind: null, audienceCategories: [] });
  });

  it('republishing replaces kind and audience', async () => {
    await sessionDraft('rt');
    await db().query(`update public.session_drafts set kind = 'roundtable', audience_categories = '{investor}'`);
    await call(publishSession, admin, { draftId: 'rt' });
    await sessionDraft('rt');
    await call(publishSession, admin, { draftId: 'rt' });
    expect(await row('sessions', { id: 'rt' })).toMatchObject({ kind: null, audienceCategories: [] });
  });

  it('validates dates and venue before publishing', async () => {
    await sessionDraft('early', { startAt: fromIst(2026, 12, 10, 10), endAt: fromIst(2026, 12, 10, 11) });
    await expectError(
      call(publishSession, admin, { draftId: 'early' }),
      'invalid-argument',
      /17 Dec 2026 and 20 Dec 2026/,
    );

    await sessionDraft('late', { startAt: fromIst(2026, 12, 20, 23), endAt: fromIst(2026, 12, 21, 1) });
    await expectError(call(publishSession, admin, { draftId: 'late' }), 'invalid-argument');

    await sessionDraft('no-venue', { venueId: 'nowhere' });
    await expectError(call(publishSession, admin, { draftId: 'no-venue' }), 'invalid-argument', /existing venue/);

    await sessionDraft('hidden-venue', { venueId: 'hall-hidden' });
    await expectError(call(publishSession, admin, { draftId: 'hidden-venue' }), 'failed-precondition');

    await expectError(call(publishSession, admin, { draftId: 'missing' }), 'not-found');
    expect(await count('sessions')).toBe(0);
  });

  it('a time or venue change bumps the version, keeps history and notifies active users', async () => {
    await sessionDraft('opening');
    await call(publishSession, admin, { draftId: 'opening' });
    await sessionDraft('opening', { venueId: 'hall-b', title: 'Opening session (venue confirmed)' });
    expect((await call(publishSession, admin, { draftId: 'opening' })).version).toBe(2);

    const history = await historyOf('session_history', 'opening');
    expect(history.map((h) => [h.version, h.action])).toEqual([
      [1, 'published'],
      [2, 'updated'],
    ]);
    expect(history[0]?.snapshot.venueId).toBe('hall-a');
    const notes = await outbox('schedule_changed');
    expect(notes).toHaveLength(1);
    // Generic push copy only; suspended accounts are skipped.
    expect(notes[0]?.body).not.toMatch(/Opening|hall/i);
    expect(notes[0]?.recipientUids).toEqual(expect.arrayContaining([visitor.uid, volunteer.uid, lead.uid]));
    expect(notes[0]?.recipientUids).not.toContain(suspended.uid);
  });

  it('a wording-only change is published without notifying everyone', async () => {
    await sessionDraft('opening');
    await call(publishSession, admin, { draftId: 'opening' });
    await sessionDraft('opening', { description: 'Doors open 15 minutes early.' });
    await call(publishSession, admin, { draftId: 'opening' });
    expect(await outbox('schedule_changed')).toHaveLength(0);
  });

  it('withdrawing keeps the record (hidden from visitors), requires a reason and is audited', async () => {
    await sessionDraft('opening');
    await call(publishSession, admin, { draftId: 'opening' });
    await expectError(call(withdrawSession, admin, { sessionId: 'opening', reason: '' }), 'invalid-argument');
    expect((await call(withdrawSession, admin, { sessionId: 'opening', reason: 'Moved to day 2' })).version).toBe(2);
    expect((await row('sessions', { id: 'opening' }))?.publicationStatus).toBe('withdrawn');
    await expectError(
      call(withdrawSession, admin, { sessionId: 'opening', reason: 'Again' }),
      'failed-precondition',
      /already withdrawn/,
    );
    const [entry] = await auditEntries('session.withdrawn', 'opening');
    expect(entry?.details.reason).toBe('Moved to day 2');
    expect(await outbox('schedule_changed')).toHaveLength(1);

    // Republishing a withdrawn session is a significant change again.
    await sessionDraft('opening');
    expect((await call(publishSession, admin, { draftId: 'opening' })).version).toBe(3);
    expect(await outbox('schedule_changed')).toHaveLength(2);
  });
});

describe('announcements (§15.1)', () => {
  it('publishes to the audience; important ones are pushed with generic copy', async () => {
    await announcementDraft('desk-open');
    await expectError(call(publishAnnouncement, volunteer, { draftId: 'desk-open' }), 'permission-denied');
    expect(await call(publishAnnouncement, admin, { draftId: 'desk-open' })).toEqual({ id: 'desk-open', version: 1 });

    expect(await row('announcements', { id: 'desk-open' })).toMatchObject({
      publicationStatus: 'published',
      audienceRoles: ['visitor'],
      createdBy: admin.uid,
    });
    const [push] = await outbox('announcement');
    expect(push?.recipientUids).toEqual([visitor.uid]);
    expect(push?.body).not.toContain('8:00');
    expect(await auditEntries('announcement.published', 'desk-open')).toHaveLength(1);
  });

  it('normal announcements appear in the feed without a push', async () => {
    await announcementDraft('faq', { priority: 'normal', audienceRoles: ['visitor', 'volunteer'] });
    await call(publishAnnouncement, admin, { draftId: 'faq' });
    expect(await outbox('announcement')).toHaveLength(0);
  });

  it('withdrawal keeps the announcement and its history', async () => {
    await announcementDraft('desk-open');
    await call(publishAnnouncement, admin, { draftId: 'desk-open' });
    await call(withdrawAnnouncement, admin, { announcementId: 'desk-open', reason: 'Posted by mistake' });
    expect((await row('announcements', { id: 'desk-open' }))?.publicationStatus).toBe('withdrawn');
    expect((await historyOf('announcement_history', 'desk-open')).map((h) => h.action)).toEqual([
      'published',
      'withdrawn',
    ]);
    expect((await auditEntries('announcement.withdrawn', 'desk-open'))[0]?.details.reason).toBe('Posted by mistake');
  });
});
