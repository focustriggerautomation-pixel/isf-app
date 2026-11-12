/**
 * Static fallback in the app (HD-20, HDP-11 section 5, R-15): the last copy the app fetched
 * (kept in the offline cache), or the copy bundled at build time
 * (`node scripts/build-static-fallback.mjs --app apps/mobile/src/features/helpdesk/bundledFallback.json`).
 * Shown when the AI Help Desk cannot answer.
 */
import type { HelpdeskFallback } from '@isf/shared';
import { AppText, Banner, Card } from '@/components/ui';
import { cacheKey, useCachedLiveQuery, type Subscribe } from '@/lib/offline';
import type { Row } from '@/lib/rows';
import { getSupabase, unwrap, watchTable } from '@/lib/supabase';
import bundled from './bundledFallback.json';

const subscribeFallback: Subscribe<HelpdeskFallback | null> = (onNext, onError) =>
  watchTable(
    [{ table: 'helpdesk_fallback' }],
    async () => {
      // Row-level security returns the current event's copy only.
      const r = unwrap(await getSupabase().from('helpdesk_fallback').select('body').maybeSingle()) as Row | null;
      return (r?.body as HelpdeskFallback | undefined) ?? null;
    },
    onNext,
    onError,
  );

export function useHelpdeskFallback(): HelpdeskFallback | null {
  const live = useCachedLiveQuery({ cacheKey: cacheKey('public', 'helpdeskFallback'), subscribe: subscribeFallback });
  const b = bundled as HelpdeskFallback;
  return live.data ?? (b.eventId ? b : null);
}

export function FallbackCard({ fallback }: { fallback: HelpdeskFallback | null }) {
  return (
    <Card testID="helpdesk-fallback">
      <AppText variant="heading">While the help desk is unavailable</AppText>
      {fallback?.safetyRoute || fallback?.emergencyGuidance ? (
        <Banner
          tone="danger"
          title={fallback.safetyRoute ?? 'Get help now'}
          message={fallback.emergencyGuidance ?? undefined}
        />
      ) : null}
      {fallback?.contacts.length ? (
        fallback.contacts.map((c) => (
          <AppText key={`${c.label}${c.phone ?? ''}`} selectable>
            {[c.label, c.phone, c.email, c.hours && `(${c.hours})`].filter(Boolean).join(' · ')}
          </AppText>
        ))
      ) : (
        <AppText>Ask any volunteer or go to the help desk.</AppText>
      )}
      {fallback?.answers.slice(0, 5).map((a) => (
        <AppText key={a.question} tone="muted">
          {a.question} {a.answer}
        </AppText>
      ))}
    </Card>
  );
}
