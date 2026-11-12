import {
  ANNOUNCEMENT_PRIORITIES,
  canPublishContent,
  FUNCTION_NAMES,
  publishAnnouncementInput,
  ROLES,
  withdrawAnnouncementInput,
  type AnnouncementPriority,
  type PublishResponse,
  type Role,
} from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db, one } from '../core/db';
import { failedPrecondition, invalidArgument, notFound, permissionDenied } from '../core/errors';
import { eventForActor } from '../core/events';
import { broadcastToRoles } from './broadcast';
import { refreshHelpdeskPack } from './helpdeskPack';
import { recordPublication } from './history';

/**
 * Publish an announcement draft to its audience roles (§15.1). Important
 * announcements are also pushed; normal ones appear in the feed only.
 */
export const publishAnnouncement = callable(
  FUNCTION_NAMES.publishAnnouncement,
  publishAnnouncementInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can publish announcements.');

    const result = await db().transaction(async (tx) => {
      const d = await one<{ id: string; title: string; body: string; audience_roles: string[]; priority: string }>(
        tx,
        `select * from public.announcement_drafts where id = $1 for update`,
        [data.draftId],
      );
      if (!d) throw notFound('This draft no longer exists.');
      const audienceRoles = d.audience_roles.filter((r): r is Role => (ROLES as readonly string[]).includes(r));
      if (audienceRoles.length === 0) throw invalidArgument('Choose at least one audience.', 'audienceRoles');
      const priority: AnnouncementPriority = (ANNOUNCEMENT_PRIORITIES as readonly string[]).includes(d.priority)
        ? (d.priority as AnnouncementPriority)
        : 'normal';
      const prev = await one<{ version: number }>(
        tx,
        `select version from public.announcements where id = $1 for update`,
        [d.id],
      );
      const version = (prev?.version ?? 0) + 1;
      const announcement = { title: d.title, body: d.body, audienceRoles, priority };
      const event = await eventForActor(tx, actor);
      await tx.query(
        `insert into public.announcements (id, title, body, audience_roles, priority, publication_status, version,
           published_at, published_by, created_by, event_id)
         values ($1, $2, $3, $4::text[], $5, 'published', $6, now(), $7, $7, $8)
         on conflict (id) do update set
           title = excluded.title, body = excluded.body, audience_roles = excluded.audience_roles,
           priority = excluded.priority, publication_status = 'published', version = excluded.version,
           published_at = now(), published_by = excluded.published_by, updated_at = now()`,
        [d.id, d.title, d.body, audienceRoles, priority, version, actor.uid, event.id],
      );
      await recordPublication(
        tx,
        'announcement',
        d.id,
        { version, action: prev ? 'updated' : 'published', snapshot: announcement },
        actor.uid,
      );
      await tx.query(`delete from public.announcement_drafts where id = $1`, [d.id]);
      await auditInTransaction(tx, {
        actor,
        action: 'announcement.published',
        entityType: 'announcement',
        entityId: d.id,
        details: { version, priority, audience: audienceRoles.join(',') },
      });
      return { version, audienceRoles, priority, eventId: event.id, current: event.isCurrent };
    });

    // Only the current event's audience is notified.
    if (result.priority === 'important' && result.current) {
      await broadcastToRoles(result.audienceRoles, 'announcement', 'announcement', data.draftId);
    }
    await refreshHelpdeskPack(actor, result.eventId);
    return { id: data.draftId, version: result.version } satisfies PublishResponse;
  },
);

/** Withdraw a published announcement; it disappears from feeds but is kept with its history. */
export const withdrawAnnouncement = callable(
  FUNCTION_NAMES.withdrawAnnouncement,
  withdrawAnnouncementInput,
  async ({ actor, data }) => {
    if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can withdraw announcements.');
    const version = await db().transaction(async (tx) => {
      const a = await one<{ id: string; title: string; publication_status: string; version: number }>(
        tx,
        `select id, title, publication_status, version from public.announcements where id = $1 for update`,
        [data.announcementId],
      );
      if (!a) throw notFound('Announcement not found.');
      if (a.publication_status !== 'published') {
        throw failedPrecondition('This announcement is already withdrawn.', 'already_withdrawn');
      }
      const version = a.version + 1;
      await tx.query(
        `update public.announcements set publication_status = 'withdrawn', version = $2, updated_at = now() where id = $1`,
        [a.id, version],
      );
      await recordPublication(
        tx,
        'announcement',
        a.id,
        { version, action: 'withdrawn', snapshot: { title: a.title }, reason: data.reason },
        actor.uid,
      );
      await auditInTransaction(tx, {
        actor,
        action: 'announcement.withdrawn',
        entityType: 'announcement',
        entityId: a.id,
        details: { version, reason: data.reason },
      });
      return version;
    });
    await refreshHelpdeskPack(actor);
    return { id: data.announcementId, version } satisfies PublishResponse;
  },
);
