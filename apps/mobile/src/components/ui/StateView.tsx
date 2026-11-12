import { Ionicons } from '@expo/vector-icons';
import type { ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { Resource } from '@/lib/resource';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { Button, type IconName } from './Button';
import { StaleBanner } from './StaleBanner';

/** Large icon in a soft circular well, used by empty and error states. */
function IconWell({ icon, color, background }: { icon: IconName; color: string; background: string }) {
  const { radii, spacing } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 72,
        height: 72,
        borderRadius: radii.pill,
        backgroundColor: background,
        alignItems: 'center',
        justifyContent: 'center',
        marginBottom: spacing.xs,
      }}
    >
      <Ionicons name={icon} size={34} color={color} />
    </View>
  );
}

export function LoadingState({ label = 'Loading…' }: { label?: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl }}
      accessibilityLiveRegion="polite"
    >
      <ActivityIndicator size="large" color={colors.primary} accessibilityLabel={label} />
      <AppText tone="muted">{label}</AppText>
    </View>
  );
}

interface EmptyStateProps {
  icon?: IconName;
  title: string;
  message?: string;
  action?: { label: string; onPress: () => void };
}

export function EmptyState({ icon = 'file-tray-outline', title, message, action }: EmptyStateProps) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg }}
    >
      <IconWell icon={icon} color={colors.primary} background={colors.primarySoft} />
      <AppText variant="heading" center>
        {title}
      </AppText>
      {message ? (
        <AppText tone="muted" center>
          {message}
        </AppText>
      ) : null}
      {action ? <Button label={action.label} onPress={action.onPress} variant="secondary" fullWidth={false} /> : null}
    </View>
  );
}

function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg }}
      accessibilityRole="alert"
    >
      <IconWell icon="alert-circle-outline" color={colors.danger} background={colors.dangerBg} />
      <AppText variant="heading" center>
        Something went wrong
      </AppText>
      <AppText tone="muted" center>
        {message}
      </AppText>
      {onRetry ? (
        <Button label="Try again" onPress={onRetry} variant="secondary" icon="refresh" fullWidth={false} />
      ) : null}
    </View>
  );
}

interface ResourceViewProps<T> {
  resource: Resource<T>;
  isEmpty?: (data: T) => boolean;
  empty?: EmptyStateProps;
  loadingLabel?: string;
  children: (data: T) => ReactNode;
}

/** Renders loading, error, empty, stale and data states for a resource. */
export function ResourceView<T>({ resource, isEmpty, empty, loadingLabel, children }: ResourceViewProps<T>) {
  const { spacing } = useTheme();
  if (resource.status === 'loading' && resource.data === undefined) return <LoadingState label={loadingLabel} />;
  if (resource.data === undefined) {
    return <ErrorState message={resource.error ?? 'Could not load this information.'} onRetry={resource.refresh} />;
  }
  const data = resource.data;
  return (
    <View style={{ gap: spacing.md }}>
      {resource.isStale ? (
        <StaleBanner lastUpdated={resource.lastUpdated} error={resource.error} onRetry={resource.refresh} />
      ) : null}
      {isEmpty?.(data) ? <EmptyState {...(empty ?? { title: 'Nothing here yet' })} /> : children(data)}
    </View>
  );
}
