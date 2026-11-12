import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { AppText, Card, HeroMeta, ResourceView } from '@/components/ui';
import { formatDate } from '@/lib/time';
import { useTheme } from '@/theme';
import { useEventInfo } from '../hooks/useEventContent';

const day = (key: string) => formatDate(`${key}T06:30:00Z`);

/** The event at a glance; with `onPress` the whole card opens venues, helpdesk and FAQs. */
export function EventSummaryCard({ onPress }: { onPress?: () => void }) {
  const info = useEventInfo();
  const { colors, spacing } = useTheme();
  return (
    <ResourceView resource={info}>
      {(e) => (
        <Card
          tone="hero"
          onPress={onPress}
          accessibilityLabel={onPress ? `${e.name}. Open venues, helpdesk and FAQs` : undefined}
        >
          {/* The event website's hero lockup: gold motto, serif title, italic edition name. */}
          {e.tagline ? (
            <AppText variant="eyebrow" tone="accent">
              {e.tagline}
            </AppText>
          ) : null}
          <AppText variant="display">{e.name}</AppText>
          {e.edition ? (
            <AppText variant="subtitle" tone="muted">
              {e.edition}
            </AppText>
          ) : null}
          <HeroMeta
            items={[
              { icon: 'calendar-outline', label: `${day(e.startDate)} – ${day(e.endDate)}` },
              { icon: 'location-outline', label: e.host, tone: 'terracotta' },
            ]}
          />
          {e.welcomeDinnerDate && e.welcomeDinnerDate < e.startDate ? (
            <AppText tone="muted">
              {e.preEventLabel ?? 'From'} {day(e.welcomeDinnerDate)}
            </AppText>
          ) : null}
          {onPress ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs }}>
              <AppText variant="label" tone="accent">
                Venues, helpdesk & FAQs
              </AppText>
              <Ionicons name="arrow-forward" size={16} color={colors.onHeroAccent} importantForAccessibility="no" />
            </View>
          ) : null}
        </Card>
      )}
    </ResourceView>
  );
}
