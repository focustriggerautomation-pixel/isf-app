import { canPublishContent, FUNCTION_NAMES, saveVenueInput, type PublishResponse } from '@isf/shared';
import { auditInTransaction } from '../core/audit';
import { callable } from '../core/callable';
import { db } from '../core/db';
import { eventForActor } from '../core/events';
import { permissionDenied } from '../core/errors';
import { refreshHelpdeskPack } from './helpdeskPack';

/**
 * Create or update a venue (§10.5). Formerly a direct Super Admin write; it goes through the api
 * now so it is audited and the AI Help Desk pack, which lists published venues, is rebuilt.
 */
export const saveVenue = callable(FUNCTION_NAMES.saveVenue, saveVenueInput, async ({ actor, data }) => {
  if (!canPublishContent(actor)) throw permissionDenied('Only Super Admin can edit venues.');
  const v = data.venue;
  const eventId = await db().transaction(async (tx) => {
    const event = await eventForActor(tx, actor);
    await tx.query(
      `insert into public.venues (id, name, building, room, address, coordinates, accessibility_notes, is_confirmed, published,
         event_id)
       values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9, $10)
       on conflict (id) do update set
         name = excluded.name, building = excluded.building, room = excluded.room, address = excluded.address,
         coordinates = excluded.coordinates, accessibility_notes = excluded.accessibility_notes,
         is_confirmed = excluded.is_confirmed, published = excluded.published, updated_at = now()`,
      [
        data.id,
        v.name,
        v.building || null,
        v.room || null,
        v.address || null,
        v.coordinates ?? null, // an object: postgres.js JSON-encodes jsonb parameters itself
        v.accessibilityNotes || null,
        v.isConfirmed,
        v.published,
        event.id,
      ],
    );
    await auditInTransaction(tx, {
      actor,
      action: 'venue.saved',
      entityType: 'venue',
      entityId: data.id,
      details: { published: v.published, confirmed: v.isConfirmed },
    });
    return event.id;
  });
  await refreshHelpdeskPack(actor, eventId);
  return { id: data.id, version: 1 } satisfies PublishResponse;
});
