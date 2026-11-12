import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { View } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { BrandMark } from './BrandMark';
import { Button } from './Button';

/**
 * Last-resort screen for unexpected render errors. Users never see stack
 * traces; queued offline changes are kept because they live in storage, not
 * in the crashed component tree.
 */
export function AppErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const { colors, spacing } = useTheme();
  useEffect(() => {
    console.error('Unhandled UI error', error);
  }, [error]);
  return (
    <View
      accessibilityRole="alert"
      style={{
        flex: 1,
        justifyContent: 'center',
        padding: spacing.xl,
        gap: spacing.md,
        backgroundColor: colors.background,
      }}
    >
      <BrandMark />
      <AppText variant="title">Something went wrong</AppText>
      <AppText tone="muted">
        The app hit an unexpected problem. Nothing you saved is lost — changes waiting to sync are kept on this device.
      </AppText>
      {__DEV__ ? (
        <AppText variant="caption" tone="danger">
          {error.message}
        </AppText>
      ) : null}
      <Button label="Try again" icon="refresh" onPress={retry} />
    </View>
  );
}
