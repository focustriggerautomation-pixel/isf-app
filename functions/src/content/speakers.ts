import {
  canPublishContent,
  FUNCTION_NAMES,
  saveSpeakerInput,
  setSessionSpeakersInput,
  withdrawSpeakerInput,
  type PublishResponse,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { eventForActor } from '../core/events';
import { failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';

interface SpeakerRow {
  id: string;
  event_id: string;
  publication_status: string;
  version: number;
}

/**
 * Create or update a programme speaker (redesign Plan 1, owner decision D1). Speakers start as
 * drafts; only published speakers of the current event are visible to attendees. They are not part
 * of the AI Help Desk pack, so nothing is rebuilt and nobody is notified.
 */
export const saveSpeaker = callable(FUNCTION_NAMES.saveSpeaker, saveSpeakerInput, async ({ actor, data }) => {
  if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can edit speakers.');
  const s = data.speaker;
  const version = await db().transaction(async (tx) => {
    const event = await eventForActor(tx, actor);
    const prev = await one<SpeakerRow>(tx, `select * from public.speakers where id = $1 for update`, [s.id]);
    if (prev && prev.event_id !== event.id) {
      throw invalidArgument('This speaker ID is already used by another event.', 'id');
    }
    if (s.userId) {
      const person = await one(tx, `select 1 from public.profiles where id = $1::uuid`, [s.userId]);
      if (!person) throw invalidArgument('Choose an existing person for the speaker account.', 'userId');
    }
    const next = (prev?.version ?? 0) + 1;
    await tx.query(
      `insert into public.speakers (id, event_id, name, title, organisation, bio, user_id, publication_status, version)
       values ($1, $2, $3, $4, $5, $6, $7::uuid, $8, $9)
       on conflict (id) do update set
         name = excluded.name, title = excluded.title, organisation = excluded.organisation, bio = excluded.bio,
         user_id = excluded.user_id, publication_status = excluded.publication_status, version = excluded.version`,
      [
        s.id,
        event.id,
        s.name,
        s.title || null,
        s.organisation || null,
        s.bio,
        s.userId,
        s.published ? 'published' : 'draft',
        next,
      ],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'speaker.saved',
      entityType: 'speaker',
      entityId: s.id,
      details: { version: next, published: s.published, linkedAccount: s.userId !== null },
    });
    return next;
  });
  return { id: s.id, version } satisfies PublishResponse;
});

/** Withdraw a speaker (never deleted; hidden from everyone but Super Admin, with their session links). */
export const withdrawSpeaker = callable(
  FUNCTION_NAMES.withdrawSpeaker,
  withdrawSpeakerInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can withdraw speakers.');
    const version = await db().transaction(async (tx) => {
      const event = await eventForActor(tx, actor);
      const s = await one<SpeakerRow>(tx, `select * from public.speakers where id = $1 and event_id = $2 for update`, [
        data.speakerId,
        event.id,
      ]);
      if (!s) throw notFound('Speaker not found.');
      if (s.publication_status === 'withdrawn') {
        throw failedPrecondition('This speaker is already withdrawn.', 'already_withdrawn');
      }
      const next = s.version + 1;
      await tx.query(`update public.speakers set publication_status = 'withdrawn', version = $2 where id = $1`, [
        s.id,
        next,
      ]);
      await auditInTransaction(tx, {
        actor,
        action: 'speaker.withdrawn',
        entityType: 'speaker',
        entityId: s.id,
        details: { version: next, reason: data.reason },
      });
      return next;
    });
    return { id: data.speakerId, version } satisfies PublishResponse;
  },
);

/** Replace a published session's speakers, in order. An empty list clears it. */
export const setSessionSpeakers = callable(
  FUNCTION_NAMES.setSessionSpeakers,
  setSessionSpeakersInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can change session speakers.');
    await db().transaction(async (tx) => {
      const session = await one<{ publication_status: string; event_id: string }>(
        tx,
        `select publication_status, event_id from public.sessions where id = $1 for update`,
        [data.sessionId],
      );
      if (!session) throw notFound('Session not found.');
      if (session.publication_status !== 'published') {
        throw failedPrecondition('Only published sessions can have speakers.', 'session_withdrawn');
      }
      const ids = data.speakers.map((s) => s.speakerId);
      if (ids.length) {
        const found = await tx.query(`select id from public.speakers where id = any($1::text[]) and event_id = $2`, [
          ids,
          session.event_id,
        ]);
        if (found.length !== ids.length)
          throw invalidArgument('Choose speakers that exist for this event.', 'speakerId');
      }
      await tx.query(`delete from public.session_speakers where session_id = $1`, [data.sessionId]);
      for (const s of data.speakers) {
        await tx.query(
          `insert into public.session_speakers (session_id, speaker_id, role, sort_order) values ($1, $2, $3, $4)`,
          [data.sessionId, s.speakerId, s.role, s.sortOrder],
        );
      }
      await auditInTransaction(tx, {
        actor,
        action: 'session.speakers_set',
        entityType: 'session',
        entityId: data.sessionId,
        details: { count: data.speakers.length },
      });
    });
    return { id: data.sessionId, count: data.speakers.length };
  },
);
