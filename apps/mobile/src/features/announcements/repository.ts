/**
 * Published announcements for the caller's role (§10.5, §15.1). Row-level
 * security already hides drafts and other audiences; the query also filters
 * on the role so each person sees the announcements addressed to them.
 */
import type { Role } from '@isf/shared';
import type { Subscribe } from '@/lib/offline';
import { iso } from '@/lib/rows';
import { getSupabase, unwrapRows, watchTable } from '@/lib/supabase';
import type { AnnouncementModel } from './models';

export const announcementsRepository = {
  subscribeForRole(role: Role): Subscribe<AnnouncementModel[]> {
    return (onNext, onError) =>
      watchTable(
        [{ table: 'announcements' }],
        async () =>
          unwrapRows(
            await getSupabase()
              .from('announcements')
              .select('id, title, body, priority, published_at')
              .eq('publication_status', 'published')
              .contains('audience_roles', [role])
              .order('published_at', { ascending: false })
              .limit(50),
          ).map(
            (v) =>
              ({
                id: String(v.id),
                title: String(v.title ?? ''),
                body: String(v.body ?? ''),
                priority: v.priority === 'important' ? 'important' : 'normal',
                publishedAt: iso(v.published_at) ?? new Date(0).toISOString(),
              }) satisfies AnnouncementModel,
          ),
        onNext,
        onError,
      );
  },
};
