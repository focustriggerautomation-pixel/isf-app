import { Ionicons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { ActivityIndicator, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PressableScale } from './motion';
import { useTheme } from '@/theme';
import { AppText } from './AppText';
import { useOnHero } from './onHero';

type ButtonVariant = 'primary' | 'open' | 'secondary' | 'danger' | 'ghost';
export type IconName = ComponentProps<typeof Ionicons>['name'];

interface ButtonProps {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * Actions from the redesign (canvas "Components → Actions"): one filled action per screen. Ember ink
 * (`primary`) for the step forward, forest (`open`) for opening things, outline (`secondary`) for
 * everything else; `danger` is outlined red and `ghost` a text action. Inside a hero section the
 * low-emphasis variants switch to ivory and gold automatically.
 */
export function Button({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  fullWidth = true,
  accessibilityHint,
  testID,
  style,
}: ButtonProps) {
  const { colors, radii, spacing, minTouchTarget, shadows } = useTheme();
  const onHero = useOnHero();
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const inactive = disabled || loading;
  const palette = {
    primary: { bg: colors.cta, pressed: colors.ctaPressed, fg: colors.onCta, border: colors.cta },
    open: onHero
      ? { bg: colors.ember, pressed: colors.ctaPressed, fg: colors.hero, border: colors.ember }
      : { bg: colors.open, pressed: colors.primaryPressed, fg: colors.onOpen, border: colors.open },
    secondary: onHero
      ? { bg: 'transparent', pressed: colors.heroEnd, fg: colors.onHero, border: colors.onHeroMuted }
      : { bg: colors.surface, pressed: colors.surfaceAlt, fg: colors.open, border: colors.outline },
    // Outlined, so it never competes with the terracotta call to action beside it.
    danger: { bg: colors.surface, pressed: colors.dangerBg, fg: colors.danger, border: colors.danger },
    ghost: onHero
      ? { bg: 'transparent', pressed: colors.heroEnd, fg: colors.onHeroAccent, border: 'transparent' }
      : { bg: 'transparent', pressed: colors.primarySoft, fg: colors.primary, border: 'transparent' },
  }[variant];

  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: minTouchTarget,
          borderRadius: radii.md,
          paddingHorizontal: variant === 'ghost' ? spacing.md : spacing.xl,
          backgroundColor: pressed || hovered ? palette.pressed : palette.bg,
          borderColor: palette.border,
          opacity: inactive ? 0.5 : 1,
          alignSelf: fullWidth ? 'stretch' : 'flex-start',
        },
        variant === 'primary' && !inactive && { boxShadow: shadows.cta },
        focused && { outlineColor: colors.focus, outlineWidth: 2, outlineStyle: 'solid', outlineOffset: 2 },
        style,
      ]}
    >
      <View style={styles.content}>
        {loading ? (
          <ActivityIndicator color={palette.fg} />
        ) : icon ? (
          <Ionicons name={icon} size={20} color={palette.fg} />
        ) : null}
        <AppText variant="button" style={{ color: palette.fg }}>
          {label}
        </AppText>
      </View>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: 1, justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
});
