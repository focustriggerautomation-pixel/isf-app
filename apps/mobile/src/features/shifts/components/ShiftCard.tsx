import type { ReactNode } from 'react';
import { View } from 'react-native';
import { TEAMS } from '@isf/shared';
import { AppText, Badge, Card } from '@/components/ui';
import { formatDate, formatTimeRange } from '@/lib/time';
import { useTheme } from '@/theme';
import type { AttendanceModel, ShiftModel } from '../models';

export function ShiftCard({
  shift,
  attendance,
  children,
}: {
  shift: ShiftModel;
  attendance?: AttendanceModel | null;
  children?: ReactNode;
}) {
  const { spacing } = useTheme();
  return (
    <Card tone={shift.status === 'cancelled' ? 'warning' : 'default'}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {shift.status === 'cancelled' ? <Badge label="CANCELLED" tone="warning" /> : null}
        {attendance ? (
          <Badge
            label={attendance.status.replace('_', ' ').toUpperCase()}
            tone={
              attendance.status === 'absent' ? 'danger' : attendance.status === 'checked_in' ? 'success' : 'neutral'
            }
          />
        ) : null}
      </View>
      <AppText variant="bodyStrong">{shift.title}</AppText>
      <AppText tone="muted">
        {formatDate(shift.startAt)} · {formatTimeRange(shift.startAt, shift.endAt)} IST
      </AppText>
      <AppText variant="caption" tone="muted">
        {[TEAMS.find((t) => t.id === shift.teamId)?.name, shift.locationText].filter(Boolean).join(' · ')}
      </AppText>
      {shift.notes ? <AppText>{shift.notes}</AppText> : null}
      {children}
    </Card>
  );
}
