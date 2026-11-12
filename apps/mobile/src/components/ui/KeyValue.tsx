import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

export function KeyValue({
  label,
  value,
  testID,
}: {
  label: string;
  value: string | null | undefined;
  testID?: string;
}) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.xs }} testID={testID} accessible>
      <AppText tone="muted" style={{ width: 120 }}>
        {label}
      </AppText>
      <AppText style={{ flex: 1 }}>{value ?? '—'}</AppText>
    </View>
  );
}
