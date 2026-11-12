import { Text, type TextProps } from 'react-native';
import { useTheme, type ColorPalette, type TextVariant } from '@/theme';
import { useOnHero } from './onHero';

type TextTone = 'default' | 'muted' | 'primary' | 'accent' | 'danger' | 'success' | 'warning' | 'inverse' | 'onPrimary';

/** Running text reads in the softer body colour; headings and labels in the ink colour. */
const BODY_VARIANTS: readonly TextVariant[] = ['body', 'caption'];

const toneColor = (tone: TextTone, variant: TextVariant, c: ColorPalette, onHero: boolean): string => {
  if (onHero) {
    return {
      default: c.onHero,
      muted: c.onHeroMuted,
      primary: c.onHeroAccent,
      accent: c.onHeroAccent,
      // The hero is light in the light palette and dark in the dark one, like the page.
      danger: c.danger,
      success: c.success,
      warning: c.warning,
      inverse: c.text,
      onPrimary: c.onPrimary,
    }[tone];
  }
  return {
    default: BODY_VARIANTS.includes(variant) ? c.textBody : c.text,
    muted: c.textMuted,
    primary: c.primary,
    accent: c.ctaPressed,
    danger: c.danger,
    success: c.success,
    warning: c.warning,
    inverse: c.textInverse,
    onPrimary: c.onPrimary,
  }[tone];
};

interface AppTextProps extends TextProps {
  variant?: TextVariant;
  tone?: TextTone;
  center?: boolean;
}

export function AppText({ variant = 'body', tone = 'default', center, style, ...rest }: AppTextProps) {
  const theme = useTheme();
  const onHero = useOnHero();
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading';
  return (
    <Text
      accessibilityRole={isHeading ? 'header' : undefined}
      style={[
        theme.typography[variant],
        { color: toneColor(tone, variant, theme.colors, onHero) },
        center && { textAlign: 'center' },
        style,
      ]}
      {...rest}
    />
  );
}
