import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import { formatRelativeUpdate } from '@/lib/time';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface StaleBannerProps {
  lastUpdated: number | null;
  error?: string | null;
  onRetry?: () => void;
}

/** Shown when data comes from the offline cache or could not be refreshed (§12.1). */
export function StaleBanner({ lastUpdated, error, onRetry }: StaleBannerProps) {
  const { colors, radii, spacing } = useTheme();
  const when = lastUpdated ? formatRelativeUpdate(lastUpdated) : 'an earlier session';
  return (
    <Pressable
      onPress={onRetry}
      disabled={!onRetry}
      accessibilityRole={onRetry ? 'button' : 'text'}
      accessibilityLabel={`Showing saved information from ${when}.${onRetry ? ' Tap to refresh.' : ''}`}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.sm,
        padding: spacing.md,
        borderRadius: radii.md,
        backgroundColor: colors.warningBg,
      }}
    >
      <Ionicons name="cloud-offline-outline" size={20} color={colors.warning} />
      <View style={{ flex: 1 }}>
        <AppText variant="label" tone="warning">
          Showing saved information
        </AppText>
        <AppText variant="caption" tone="warning">
          Last updated {when}.{error ? ` ${error}` : ''}
          {onRetry ? ' Tap to refresh.' : ''}
        </AppText>
      </View>
    </Pressable>
  );
}
