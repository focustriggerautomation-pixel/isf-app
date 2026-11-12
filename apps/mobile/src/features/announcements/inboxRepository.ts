/** In-app notification inbox (§11): the details behind every push. */
import type { NotificationType } from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso } from '@/lib/rows';
import { getSupabase, unwrap, unwrapRows, watchTable } from '@/lib/supabase';

export interface InboxItemModel {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  entityType: string | null;
  entityId: string | null;
  createdAt: string | null;
  read: boolean;
}

export const inboxRepository = {
  subscribe(uid: string): Subscribe<InboxItemModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'inbox', filter: `user_id=eq.${uid}` }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('inbox')
              .select('*')
              .eq('user_id', uid)
              .order('created_at', { ascending: false })
              .limit(100),
          ).map((v) => ({
            id: String(v.id),
            type: v.type as NotificationType,
            title: String(v.title ?? ''),
            body: String(v.body ?? ''),
            entityType: (v.entity_type as string | null) ?? null,
            entityId: (v.entity_id as string | null) ?? null,
            createdAt: iso(v.created_at),
            read: !!v.read_at,
          })),
        onNext,
        onError,
      );
  },
  /** Only `read_at` is writable by the owner; the server sets the time. */
  async markRead(uid: string, id: string): Promise<void> {
    unwrap(await getSupabase().from('inbox').update({ read_at: new Date().toISOString() }).match({ id, user_id: uid }));
  },
};
