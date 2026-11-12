import { useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Card } from '@/components/ui';
import { formatTimeRange } from '@/lib/time';
import { useTheme } from '@/theme';
import type { SessionModel } from '../models';

export function SessionCard({ session }: { session: SessionModel }) {
  const { spacing } = useTheme();
  const [open, setOpen] = useState(false);
  const time = session.timeConfirmed ? formatTimeRange(session.startAt, session.endAt) : 'Time TBA';
  const venue = session.venueName ?? 'Venue TBA';
  return (
    <Card
      onPress={session.description ? () => setOpen((o) => !o) : undefined}
      accessibilityLabel={`${session.title}. ${time}. ${venue}.${session.isTentative ? ' Tentative.' : ''}`}
      accessibilityHint={session.description ? (open ? 'Hides details' : 'Shows details') : undefined}
      testID={`session-${session.id}`}
    >
      <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
        <AppText variant="label" tone="primary">
          {time}
        </AppText>
        {session.isTentative ? <Badge label="TENTATIVE" tone="warning" /> : null}
        {session.track ? <Badge label={session.track} tone="info" /> : null}
      </View>
      <AppText variant="heading">{session.title}</AppText>
      <AppText tone="muted">{venue}</AppText>
      {open && session.description ? <AppText>{session.description}</AppText> : null}
    </Card>
  );
}
