import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GUTTER, useTheme } from '@/theme';
import { AppText } from './AppText';
import { PressableScale } from './motion';

interface ScreenProps {
  title?: string;
  subtitle?: string;
  headerRight?: ReactNode;
  /** Banners (offline/stale/pending sync) shown under the header. */
  banner?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  testID?: string;
  /** Screens inside a stack with a native header don't need the top inset. */
  edges?: ('top' | 'bottom')[];
  /** Show a back button (detail screens reached from a tab). */
  showBack?: boolean;
  /** Lets the screen scroll its own content, e.g. back to a form (scrolling screens only). */
  scrollViewRef?: RefObject<ComponentRef<typeof ScrollView> | null>;
}

/** Space kept between a focused text box and the top of the keyboard (dp). */
const KEYBOARD_MARGIN = 24;

/**
 * Keeps the focused text box visible above the on-screen keyboard. Android apps are edge-to-edge,
 * so the window no longer shrinks for the keyboard; the Screen pads itself (KeyboardAvoidingView)
 * and this scrolls the content just enough when the focused box would sit under the keyboard.
 * Only a box inside this screen's own scroll content counts: `measureLayout` fails for any other
 * (a footer box, or a screen of another tab that stays mounted), so those never scroll here.
 */
function useKeepFocusedInputVisible(enabled: boolean, external?: RefObject<ComponentRef<typeof ScrollView> | null>) {
  const own = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollRef = external ?? own;
  const contentRef = useRef<ComponentRef<typeof View>>(null);
  const footerHeight = useRef(0);
  const offset = useRef(0);
  useEffect(() => {
    if (!enabled || Platform.OS === 'web') return;
    const sub = Keyboard.addListener('keyboardDidShow', (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      const input = TextInput.State.currentlyFocusedInput();
      const content = contentRef.current;
      const scroll = scrollRef.current;
      if (!input || !content || !scroll) return;
      input.measureLayout(
        content,
        (_x, y, _width, height) => {
          // The scroll view's top on screen turns the keyboard's position into content coordinates.
          scroll.measureInWindow((_sx, scrollTop, _sw, scrollHeight) => {
            const visibleBottom =
              offset.current + Math.min(scrollHeight, keyboardTop - footerHeight.current - scrollTop);
            const tooLow = y + height + KEYBOARD_MARGIN - visibleBottom;
            if (tooLow > 0) scroll.scrollTo({ y: offset.current + tooLow, animated: true });
            else if (y - KEYBOARD_MARGIN < offset.current)
              scroll.scrollTo({ y: Math.max(0, y - KEYBOARD_MARGIN), animated: true });
          });
        },
        () => {
          // Not inside this screen's scroll content: nothing to do here.
        },
      );
    });
    return () => sub.remove();
  }, [enabled, scrollRef]);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  };
  const onFooterLayout = (e: LayoutChangeEvent) => {
    footerHeight.current = e.nativeEvent.layout.height;
  };
  return { scrollRef, contentRef, onScroll, onFooterLayout };
}

/** Content stays readable on tablets and the web: centred, never wider than this. */
const MAX_CONTENT_WIDTH = 720;

export function Screen({
  title,
  subtitle,
  headerRight,
  banner,
  children,
  scroll = true,
  refreshing = false,
  onRefresh,
  footer,
  testID,
  edges = ['top'],
  showBack = false,
  scrollViewRef,
}: ScreenProps) {
  const { colors, spacing, minTouchTarget, radii, shadows } = useTheme();
  const router = useRouter();
  const { scrollRef, contentRef, onScroll, onFooterLayout } = useKeepFocusedInputVisible(scroll, scrollViewRef);
  const header =
    title || headerRight || showBack ? (
      <View
        style={[
          styles.header,
          styles.column,
          { paddingHorizontal: GUTTER, paddingTop: spacing.xl, paddingBottom: spacing.sm, gap: spacing.md },
        ]}
      >
        {showBack ? (
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Go back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={({ pressed }) => ({
              width: minTouchTarget,
              height: minTouchTarget,
              borderRadius: radii.pill,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
              borderWidth: 1,
              borderColor: colors.border,
              boxShadow: shadows.card,
            })}
          >
            <Ionicons name="chevron-back" size={24} color={colors.primary} />
          </PressableScale>
        ) : null}
        <View style={{ flex: 1, gap: spacing.xs }}>
          {title ? <AppText variant="title">{title}</AppText> : null}
          {subtitle ? <AppText tone="muted">{subtitle}</AppText> : null}
        </View>
        {headerRight}
      </View>
    ) : null;

  const body = (
    <View
      ref={contentRef}
      style={[styles.column, { gap: spacing.lg, paddingHorizontal: GUTTER, paddingVertical: spacing.md }]}
    >
      {children}
    </View>
  );

  return (
    <SafeAreaView edges={edges} style={[styles.flex, { backgroundColor: colors.background }]} testID={testID}>
      {/* Both platforms: on edge-to-edge Android the window does not resize for the keyboard. */}
      <KeyboardAvoidingView behavior="padding" style={styles.flex}>
        {header}
        {banner ? <View style={styles.column}>{banner}</View> : null}
        {scroll ? (
          <ScrollView
            ref={scrollRef}
            style={styles.flex}
            // Clears the floating tab bar (canvas: 56 above the tab bar).
            contentContainerStyle={{ paddingBottom: spacing.xxxl + 56 }}
            keyboardShouldPersistTaps="handled"
            onScroll={onScroll}
            scrollEventThrottle={64}
            refreshControl={
              onRefresh ? (
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={colors.primary}
                  colors={[colors.primary]}
                  progressBackgroundColor={colors.surface}
                />
              ) : undefined
            }
          >
            {body}
          </ScrollView>
        ) : (
          <View style={styles.flex}>{body}</View>
        )}
        {footer ? (
          <View
            onLayout={onFooterLayout}
            style={{
              paddingHorizontal: GUTTER,
              paddingVertical: spacing.lg,
              borderTopWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surface,
            }}
          >
            <View style={styles.column}>{footer}</View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center' },
  column: { width: '100%', maxWidth: MAX_CONTENT_WIDTH, alignSelf: 'center' },
});
