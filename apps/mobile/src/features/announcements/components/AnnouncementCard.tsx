import { View } from 'react-native';
import { AppText, Badge, Card } from '@/components/ui';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import type { AnnouncementModel } from '../models';

export function AnnouncementCard({
  announcement,
  compact = false,
}: {
  announcement: AnnouncementModel;
  compact?: boolean;
}) {
  const { colors, spacing } = useTheme();
  const important = announcement.priority === 'important';
  return (
    <Card
      tone={important ? 'highlight' : 'default'}
      stripe={important ? colors.cta : colors.swatches.clay.solid}
      testID={`announcement-${announcement.id}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' }}>
        {important ? <Badge label="IMPORTANT" tone="danger" /> : null}
        <AppText variant="caption" tone="muted">
          {formatDateTime(announcement.publishedAt)}
        </AppText>
      </View>
      <AppText variant="heading">{announcement.title}</AppText>
      <AppText numberOfLines={compact ? 3 : undefined}>{announcement.body}</AppText>
    </Card>
  );
}
