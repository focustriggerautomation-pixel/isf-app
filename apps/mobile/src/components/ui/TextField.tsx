import { Ionicons } from '@expo/vector-icons';
import { forwardRef, useState, type ComponentRef } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '@/theme';
import { AppText } from './AppText';

interface TextFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string | null;
  hint?: string;
  required?: boolean;
}

export const TextField = forwardRef<ComponentRef<typeof TextInput>, TextFieldProps>(function TextField(
  { label, error, hint, required, multiline, onFocus, onBlur, secureTextEntry, ...rest },
  ref,
) {
  const { colors, radii, spacing, minTouchTarget, typography } = useTheme();
  const [focused, setFocused] = useState(false);
  // Password fields get an eye button so people can check what they typed (hidden by default).
  const [revealed, setRevealed] = useState(false);
  const isPassword = !!secureTextEntry && !multiline;
  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label">
        {label}
        {required ? <AppText tone="danger"> *</AppText> : null}
      </AppText>
      <View style={{ justifyContent: 'center' }}>
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? hint}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          multiline={multiline}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            typography.body,
            {
              minHeight: multiline ? minTouchTarget * 2 : minTouchTarget + 4,
              borderRadius: radii.md,
              borderCurve: 'continuous',
              borderWidth: focused || error ? 1.5 : 1,
              paddingHorizontal: spacing.lg,
              paddingRight: isPassword ? minTouchTarget + spacing.sm : spacing.lg,
              paddingVertical: spacing.md,
              backgroundColor: colors.surface,
              color: colors.text,
              borderColor: error ? colors.danger : focused ? colors.primary : colors.border,
              textAlignVertical: multiline ? 'top' : 'center',
              // The border shows focus; hide the browser's default focus outline on web.
              outlineWidth: 0,
            },
          ]}
          {...rest}
          secureTextEntry={isPassword ? !revealed : secureTextEntry}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((r) => !r)}
            hitSlop={4}
            style={{
              position: 'absolute',
              right: spacing.xs,
              width: minTouchTarget,
              height: minTouchTarget,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Ionicons name={revealed ? 'eye-off-outline' : 'eye-outline'} size={22} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" tone="danger" accessibilityLiveRegion="polite" accessibilityRole="alert">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" tone="muted">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
});
