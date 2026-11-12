/**
 * First-login walkthrough, guided by Jatha: a welcome step, one step per key
 * area of the app (home, schedule, pass, help desk — `ONBOARDING_STEPS`), and
 * a closing step. `Skip` (every step but the last) and `Next` past the last
 * content step both land on the closing step and mark onboarding seen there,
 * once — so mashing either button never double-marks it.
 */
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useSession } from '@/features/auth';
import { roleHome } from '@/navigation/roles';
import { JathaMascot, type JathaState } from '@/components/mascot';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useInsets } from '@/components/sky/useInsets';
import { AppText, Button } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { useTheme } from '@/theme';
import { markOnboardingSeen } from './storage';
import { ONBOARDING_STEPS } from './steps';

const TOTAL_CONTENT_STEPS = ONBOARDING_STEPS.length;
/** The closing step's index: one past the last content step. */
const DONE_STEP = TOTAL_CONTENT_STEPS + 1;

export function OnboardingWalkthrough() {
  const { colors, spacing, radii, shadows } = useTheme();
  const insets = useInsets();
  const session = useSession();
  const [step, setStep] = useState(0);
  const marked = useRef(false);

  // Reached by either path (Next past the last content step, or Skip from anywhere):
  // mark onboarding seen exactly once, guarded so mashing a button never double-calls it.
  // Called synchronously from the handler itself (not a step-watching effect), so it
  // fires in the same tick as the press that reaches the done step.
  const markSeenOnce = () => {
    if (!marked.current) {
      marked.current = true;
      void markOnboardingSeen();
    }
  };

  const isWelcome = step === 0;
  const isDone = step === DONE_STEP;
  const current = ONBOARDING_STEPS[step - 1];

  const mascotState: JathaState = isWelcome ? 'idle' : isDone ? 'success' : (current?.mascotState ?? 'idle');
  const title = isWelcome ? "Hi, I'm Jatha." : isDone ? "That's the tour." : (current?.title ?? '');
  const body = isWelcome
    ? "I'll be with you throughout the event. Let me show you around — it only takes a moment."
    : isDone
      ? "Jump in whenever you're ready — I'm always one tap away if you need a hand."
      : (current?.body ?? '');

  const next = () => {
    if (step + 1 >= DONE_STEP) markSeenOnce();
    setStep((s) => Math.min(s + 1, DONE_STEP));
  };
  const back = () => setStep((s) => Math.max(s - 1, 0));
  const skip = () => {
    markSeenOnce();
    setStep(DONE_STEP);
  };
  const getStarted = () => router.replace(roleHome(session.role));

  const primary = isWelcome
    ? { label: "Let's go", onPress: next, testID: 'onboarding-next' }
    : isDone
      ? { label: 'Get started', onPress: getStarted, testID: 'onboarding-get-started' }
      : { label: 'Next', onPress: next, testID: 'onboarding-next' };
  // Dots for the welcome and every content step (canvas: five), the current one an ember pill.
  const dots = TOTAL_CONTENT_STEPS + 1;

  return (
    <View
      testID="onboarding-walkthrough"
      style={{
        flex: 1,
        backgroundColor: colors.background,
        paddingTop: Math.max(insets.top, 24),
        paddingBottom: Math.max(insets.bottom, 16) + spacing.md,
        paddingHorizontal: spacing.xl,
      }}
    >
      <View style={{ minHeight: 48, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        {!isWelcome && !isDone ? (
          <PressableScale
            accessibilityRole="button"
            onPress={back}
            testID="onboarding-back"
            style={{ minHeight: 48, minWidth: 48, justifyContent: 'center' }}
          >
            <AppText variant="label" tone="muted">
              Back
            </AppText>
          </PressableScale>
        ) : (
          <View />
        )}
        {!isDone ? (
          <PressableScale
            accessibilityRole="button"
            onPress={skip}
            testID="onboarding-skip"
            style={{ minHeight: 48, minWidth: 48, alignItems: 'flex-end', justifyContent: 'center' }}
          >
            <AppText variant="label" tone="muted">
              Skip
            </AppText>
          </PressableScale>
        ) : null}
      </View>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.lg }}>
        <View style={{ alignItems: 'center', justifyContent: 'center' }}>
          {/* A warm glow behind Jatha (canvas). */}
          <View aria-hidden pointerEvents="none" style={{ position: 'absolute', width: 260, height: 260 }}>
            <Svg width={260} height={260}>
              <Defs>
                <RadialGradient id="jatha-glow" cx="50%" cy="50%" r="50%">
                  <Stop offset="0" stopColor={colors.accent} stopOpacity={0.32} />
                  <Stop offset="1" stopColor={colors.accent} stopOpacity={0} />
                </RadialGradient>
              </Defs>
              <Rect x="0" y="0" width="260" height="260" fill="url(#jatha-glow)" />
            </Svg>
          </View>
          <JathaMascot state={mascotState} size={120} testID="onboarding-mascot" />
        </View>
        <AppText variant="title" center accessibilityRole="header" style={{ fontSize: 30, lineHeight: 38 }}>
          {title}
        </AppText>
        <AppText center tone="muted" style={{ maxWidth: 320 }}>
          {body}
        </AppText>
      </View>
      {!isDone ? (
        <View
          accessible
          accessibilityRole="progressbar"
          accessibilityLabel={isWelcome ? 'Welcome' : `Step ${step} of ${TOTAL_CONTENT_STEPS}`}
          style={{ flexDirection: 'row', gap: 6, alignSelf: 'center', marginBottom: spacing.xl }}
        >
          {Array.from({ length: dots }, (_, i) => (
            <View
              key={i}
              style={{
                width: i === step ? 18 : 6,
                height: 6,
                borderRadius: radii.pill,
                backgroundColor: i === step ? colors.cta : colors.neutralBg,
              }}
            />
          ))}
        </View>
      ) : null}
      <Button
        label={primary.label}
        variant="open"
        onPress={primary.onPress}
        testID={primary.testID}
        style={{ minHeight: 56, borderRadius: 999, boxShadow: shadows.raised }}
      />
    </View>
  );
}
