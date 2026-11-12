# S3 event context

- **In:** event ID from the channel; the pack cache.
- **Out:** the event's active pack, or none.
- **Codes:** PASS, EVENT_UNKNOWN, EVENT_ARCHIVED. Only the selected event's pack is ever used (G-RT-05).
- **Tests:** `functions/test/helpdesk/engine.unit.test.ts` (S3 event).
