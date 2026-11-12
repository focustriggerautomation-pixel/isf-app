/**
 * Motion primitives. Every pressable shares one near-imperceptible press
 * response (3% smaller in 120 ms, eased out), and lists the user is waiting
 * on fade up once on first load. Both use React Native's Animated with the
 * native driver (transform and opacity only), so the animation runs on the UI
 * thread, and both respect the system's Reduce Motion setting.
 */
import { useEffect, useState, type ReactNode } from 'react';
import {
  Animated,
  Easing,
  Pressable,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useReducedMotion } from './useReducedMotion';

/** Strong ease-out for UI that responds to the user. */
const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  /** How far the element shrinks while pressed (0.97 for most; 0.94 for small round buttons). */
  scaleTo?: number;
}

/** A Pressable that shrinks slightly while held: feedback on press-in, commit on release. */
export function PressableScale({
  style,
  scaleTo = 0.97,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  // One Animated.Value per element for its lifetime (useState keeps it stable without a ref).
  const [scale] = useState(() => new Animated.Value(1));
  const to = (value: number) =>
    Animated.timing(scale, { toValue: value, duration: 120, easing: EASE_OUT, useNativeDriver: true }).start();
  const base = typeof style === 'function' ? style({ pressed, hovered: false }) : style;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      pressRetentionOffset={16}
      onPressIn={(e) => {
        setPressed(true);
        if (!reduced && !disabled) to(scaleTo);
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        setPressed(false);
        to(1);
        onPressOut?.(e);
      }}
      style={[base, { transform: [{ scale }] }]}
    />
  );
}

/**
 * Fades a list item up into place on first render, staggered by `index`
 * (40 ms apart, capped so long lists do not keep the user waiting). Only for
 * plain mapped lists, never rows of a virtualised list.
 */
export function Appear({
  index = 0,
  children,
  style,
}: {
  index?: number;
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduced = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(progress, {
      toValue: 1,
      duration: 250,
      delay: Math.min(index, 8) * 40,
      easing: EASE_OUT,
      useNativeDriver: true,
    }).start();
  }, [index, progress]);
  if (reduced) return <Animated.View style={style}>{children}</Animated.View>;
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: progress,
          transform: [{ translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
