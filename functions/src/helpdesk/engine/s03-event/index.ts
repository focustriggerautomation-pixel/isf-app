/**
 * S3 event context (HDP-07 section 4, G-RT-05). The app sends its selected event; only that event's
 * active pack is used, so one event's content can never answer for another (HR-E-03). WhatsApp's
 * "which event?" question arrives with the WhatsApp channel in phase 4.
 */
import type { LoadedPack } from '../../types';

export type EventResult = { pack: LoadedPack; code: 'PASS' } | { pack: null; code: 'EVENT_UNKNOWN' | 'EVENT_ARCHIVED' };

export async function selectEvent(
  packs: { get(eventId: string): Promise<LoadedPack | null> },
  eventId: string,
): Promise<EventResult> {
  const pack = await packs.get(eventId);
  if (!pack || pack.eventId !== eventId) return { pack: null, code: 'EVENT_UNKNOWN' };
  if (pack.body.event.status === 'archived') return { pack: null, code: 'EVENT_ARCHIVED' };
  return { pack, code: 'PASS' };
}
