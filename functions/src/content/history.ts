import type { Sql } from '../core/db';

/** `drafted`: a saved but unpublished version (FAQs and Help Desk items keep those too). */
type PublicationAction = 'published' | 'updated' | 'withdrawn' | 'drafted';

const TABLES = {
  session: { table: 'public.session_history', key: 'session_id' },
  announcement: { table: 'public.announcement_history', key: 'announcement_id' },
  faq: { table: 'public.faq_history', key: 'faq_id' },
  helpdeskAnswer: { table: 'public.helpdesk_answer_history', key: 'answer_id' },
} as const;

/** One history entry per published version, kept forever (§15.2 "preserve significant change history"). */
export async function recordPublication(
  tx: Sql,
  kind: keyof typeof TABLES,
  id: string,
  entry: { version: number; action: PublicationAction; snapshot: Record<string, unknown>; reason?: string | null },
  actorUid: string,
): Promise<void> {
  const { table, key } = TABLES[kind];
  await tx.query(
    `insert into ${table} (${key}, version, action, snapshot, reason, actor_uid) values ($1, $2, $3, $4::jsonb, $5, $6)`,
    [id, entry.version, entry.action, JSON.stringify(entry.snapshot), entry.reason ?? null, actorUid],
  );
}
