# Motion & Jatha Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the real ISFApp mobile app a reactive Jatha mascot (wired to the Help Desk's actual send/receive state) and a first-login onboarding walkthrough that uses it, built on a small extension of the app's existing motion primitives — all additive, with nothing existing changed in behavior.

**Architecture:** Extract the existing `useReducedMotion` hook out of `components/ui/motion.tsx` into its own module so a new `JathaMascot` component can share it without duplicating. Build `JathaMascot` as inline `react-native-svg` paths (ported 1:1 from the already-approved design-canvas artwork) driven by `react-native-reanimated` for its ring pulse, thinking dots and cross-fade between expressions. Wire it into the real `AskScreen` by deriving its state from values `AskScreen` already owns (`busy`, a new `typing` flag, a new `justAnswered` flag) — no change to `helpdeskRepository` or any backend contract. Onboarding is a new `features/onboarding` module: an AsyncStorage-backed "seen" flag (same pattern as the existing `GuideCard` dismissal), a 6-step walkthrough screen, a gate in `app/index.tsx`, and a "Replay the welcome tour" row on Profile next to the existing "Show app tips again" row.

**Tech Stack:** React Native (Expo Router), TypeScript, `react-native-svg` (already a dependency, `^15.16.0`), `react-native-reanimated` (already a dependency, `4.7.1`, not yet used anywhere in `src` — this plan is its first use), `@react-native-async-storage/async-storage` (already used by `GuideCard`), Jest + `@testing-library/react-native` (`await render(...)` convention already in use).

**Spec:** This plan's spec is the user's own request, recorded here since no separate spec file exists: "Audit the entire application and transform all screens from static interfaces into a polished, interactive experience with professional motion design... Animate the existing dashboards, schedules, task management, scanner, admin panel, onboarding, and Jatha AI mascot according to their actual application states... Preserve the existing design, functionality, APIs, authentication, and backend integrations... perform a complete bug audit... Run lint, type checks, tests, and production builds." Two scoping decisions were confirmed with the user before this plan was written: (1) Jatha's mascot and the onboarding walkthrough do not exist yet in the real app (only in the design canvas) and should be built now, as real features, as part of this work; (2) the mascot is hand-built SVG + Reanimated, not Rive (the uncommitted `@rive-app/react-native` / `react-native-nitro-modules` package.json entries are unrelated to this plan and stay untouched).

This plan covers the foundation only: the mascot component, its real wiring into the Help Desk, and the onboarding flow. It does **not** cover applying motion to the ~50 other existing screens (dashboards per role, Schedule, tasks, scanner, admin panel) or the full lint/typecheck/test/build bug-audit pass the user also asked for — those are independent subsystems and will be written as two follow-up plans (`motion-rollout` and `bug-audit-and-release-gate`) once this one has landed, per the scope-check in `superpowers:writing-plans`.

## Global Constraints

- Do not modify `functions/src/helpdesk/` (backend engine, Edge Functions, `helpdesk` schema) — CLAUDE.md: "The Help Desk is an isolated module with its own Edge Functions, `helpdesk` schema and code folder `functions/src/helpdesk/`... Do not read or write ISFApp business tables from Help Desk code." Everything in this plan is UI-layer only (`apps/mobile/src`), calling the existing `helpdeskRepository.send` unchanged.
- Do not change `helpdeskRepository`, `HelpdeskAction`, `HelpdeskReply`, or any other existing type/API surface.
- Every new animation must go through the native driver equivalent (Reanimated runs on the UI thread by default) and must check the existing `useReducedMotion()` hook; when reduced motion is on, render the end state with no animation, matching `PressableScale`/`Appear`'s existing behavior.
- New AsyncStorage keys are prefixed `isf:onboarding:` (distinct from `GuideCard`'s `isf:guide-dismissed:` prefix) so `resetGuides()` cannot accidentally clear onboarding state or vice versa.
- `npm run typecheck` and `npm run lint` (in `apps/mobile`) and the existing Jest suite must stay green after every task — this plan does not touch unrelated screens, so no existing test should need to change.

## Review Focus

- **AsyncStorage unavailable/throws** (e.g. first run before storage is ready): onboarding must default to *not yet seen* only once, and a storage failure on read must not crash `app/index.tsx`'s redirect — it must fall back to skipping onboarding (never trap the user on a broken screen), mirroring `GuideCard`'s `.catch(() => active && setVisible(true))` fallback-to-safe pattern.
- **`eventId` not yet loaded when the user types fast**: `AskScreen`'s `send` already throws if `eventId` is null; the mascot's `typing` flag must not get stuck "listening" forever if `ask()` returns early without calling `send` — verify the debounce-to-idle timer still fires.
- **Reduced Motion enabled**: `JathaMascot` must render the correct static expression (not a frozen mid-animation frame) for all five states, and the onboarding walkthrough's step transitions must not hang waiting on an animation callback that reduced motion skips.
- **Rapid back-to-back sends** (user mashes "Send" or taps two suggestion chips quickly): `busy` already guards `ask()`, but confirm the mascot's `justAnswered`-success timer from the first reply doesn't get cancelled-and-leaked (dangling `setTimeout`) by a second reply arriving before it fires — must clear the previous timer before scheduling a new one.
- **Skipping onboarding immediately on step 0**: the "seen" flag must be written on Skip exactly like on "Get started", so skipping doesn't show the walkthrough again next launch.
- **Unmounting `AskScreen` or the onboarding screen mid-animation** (user navigates away while a reply is pending or a step transition is running): all `setTimeout`/Reanimated callbacks must be cleaned up on unmount — no "update on unmounted component" warnings, matching the existing cleanup pattern in `AskScreen`'s `useEffect` (`let live = true` / `live = false`).

---

### Task 1: Extract `useReducedMotion` into its own module

**Files:**
- Create: `apps/mobile/src/components/ui/useReducedMotion.ts`
- Modify: `apps/mobile/src/components/ui/motion.tsx:8-40` (remove the hook body, import it instead)
- Test: `apps/mobile/src/components/ui/motion.test.tsx` (if it exists, confirm it still passes; if no such test file exists, skip creating one here — this is a pure extraction, covered by every existing test that renders `PressableScale`/`Appear`)

**Interfaces:**
- Produces: `useReducedMotion(): boolean` — identical behavior to the current inline hook (reads `AccessibilityInfo.isReduceMotionEnabled()`, subscribes to `reduceMotionChanged`), importable from `@/components/ui/useReducedMotion`.

- [ ] **Step 1: Move the hook**

Cut lines 25-40 of `motion.tsx` (the `useReducedMotion` function and its imports of `useEffect`/`useState`/`AccessibilityInfo`) into `apps/mobile/src/components/ui/useReducedMotion.ts`, exporting `useReducedMotion`. Keep the exact same implementation — this step changes location, not behavior.

- [ ] **Step 2: Update `motion.tsx` to import it**

`motion.tsx` now imports `{ useReducedMotion } from './useReducedMotion'` and keeps its existing `useState`/`Animated`/`Easing`/`Pressable` imports (still used by `PressableScale`/`Appear`). Remove `AccessibilityInfo` and `useEffect` from `motion.tsx`'s imports if nothing else in the file uses them.

- [ ] **Step 3: Run the existing suite**

Run: `cd apps/mobile && npx jest motion --silent 2>&1 | tail -30` (or, if no `motion.test.tsx` exists, run the full suite for one file that imports `PressableScale`/`Appear`, e.g. `npx jest src/features/schedule -t ""`)
Expected: PASS, same as before the extraction.

- [ ] **Step 4: Typecheck**

Run: `cd apps/mobile && npm run typecheck`
Expected: no errors.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/components/ui/useReducedMotion.ts apps/mobile/src/components/ui/motion.tsx
git commit -m "refactor: extract useReducedMotion for reuse by JathaMascot"
```

---

### Task 2: `JathaMascot` component

**Files:**
- Create: `apps/mobile/src/components/mascot/JathaMascot.tsx`
- Create: `apps/mobile/src/components/mascot/index.ts`
- Test: `apps/mobile/src/components/mascot/jathaMascot.test.tsx`

**Interfaces:**
- Consumes: `useReducedMotion()` from `@/components/ui/useReducedMotion` (Task 1).
- Produces: `export type JathaState = 'idle' | 'listening' | 'thinking' | 'answering' | 'success';` and `export function JathaMascot({ state, size = 46, testID }: { state: JathaState; size?: number; testID?: string }): JSX.Element` from `@/components/mascot`. Later tasks (3 and 4) import only this type and component.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/mobile/src/components/mascot/jathaMascot.test.tsx
import { render, screen } from '@testing-library/react-native';
import { JathaMascot } from './JathaMascot';

describe('JathaMascot', () => {
  it('renders with a default size and is not read by screen readers on its own', async () => {
    await render(<JathaMascot state="idle" testID="jatha" />);
    const el = screen.getByTestId('jatha');
    expect(el.props.accessibilityElementsHidden ?? el.props.importantForAccessibility).toBeTruthy();
  });

  it.each(['idle', 'listening', 'thinking', 'answering', 'success'] as const)(
    'renders without throwing for state "%s"',
    async (state) => {
      await render(<JathaMascot state={state} testID={`jatha-${state}`} />);
      expect(screen.getByTestId(`jatha-${state}`)).toBeTruthy();
    },
  );
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest src/components/mascot -v`
Expected: FAIL with "Cannot find module './JathaMascot'".

- [ ] **Step 3: Implement `JathaMascot`**

Port the mascot artwork from the design canvas verbatim (same `viewBox="0 0 56 60"`, same path data for the headphone band, ear cups, head capsule, sprout, face oval, scarf and its two diamond accents — these exact paths already exist in the canvas's `Ask.dc.html` and `Onboarding.dc.html` and are approved). Use `react-native-svg`'s `Svg`, `Path`, `Circle`, `Ellipse`, `G`, `Rect`. Render the always-present base artwork, then one of five inner face groups chosen by `state` (closed-smile eyes for `idle`/`answering`/`success`, open round eyes for `listening`/`thinking` with the thinking variant's eyes shifted up plus a small eyebrow path, a talking-mouth arc added for `answering`, and a small gold sparkle `Path` added only for `success` — same shapes as the canvas version). Wrap the whole thing in an Animated (Reanimated) `View`/`Svg`-host: a `useSharedValue` opacity that `withTiming`s from 0→1 (180ms) whenever `state` changes, so expressions cross-fade instead of popping. Add, as siblings positioned absolutely: a ring (`useSharedValue` driving `withRepeat(withTiming(...))` box-shadow-equivalent — since RN has no `box-shadow`, use a bordered `Animated.View` circle whose `opacity`/`scale` repeat — visible only when `state !== 'idle'`, colored per state (`listening` → moss `#1F6B52` / existing `colors.forest650`, `thinking`/`success` → gold `#D6B25E` / `colors.gold400`, `answering` → terracotta `colors.terracottaCta`), three bouncing dots above the head when `state === 'thinking'`, and three bars beside the head when `state === 'listening'`. When `useReducedMotion()` is true, skip `withRepeat` entirely (render the ring/dots/bars at a static, non-animated opacity) and skip the cross-fade (swap instantly). Root element gets `testID` and `importantForAccessibility="no-hide-descendants"` (the established decorative-icon pattern from `GuideCard`'s `Ionicons`).

Use the app's existing color tokens (`useTheme()` from `@/theme`) for every color instead of hardcoded hex, pulling the nearest token to each canvas color (document the exact mapping in the component's top comment): cream head → `colors.ivory50`-adjacent warm cream (check `theme/colors.ts` for the closest existing warm-cream token; if none exists within the current palette, use the literal `#FBF1DE` from the canvas and note in the comment that it is intentionally not tokenized, since no warm-cream token exists yet), ear cups/scarf → `colors.terracottaCta`, sprout → `colors.forest650`/a lighter moss tint already in `colors.ts`, face oval → `colors.forest900`, eyes/mouth → `colors.ivory50`, sparkle/dots/thinking-ring → `colors.gold400`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest src/components/mascot -v`
Expected: PASS, all 6 cases (1 + 5 parametrized).

- [ ] **Step 5: Typecheck and lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint -- src/components/mascot`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/components/mascot
git commit -m "feat: add JathaMascot, a state-driven SVG/Reanimated mascot"
```

---

### Task 3: Wire `JathaMascot` into the real `AskScreen`

**Files:**
- Modify: `apps/mobile/src/features/helpdesk/components/AskScreen.tsx:1-60` (imports, new state, header mascot)
- Modify: `apps/mobile/src/features/helpdesk/helpdesk.test.tsx` (add mascot-state assertions to the existing describe block — this feature folder tests by feature, not per-component, so no new test file)

**Interfaces:**
- Consumes: `JathaMascot`, `JathaState` from `@/components/mascot` (Task 2).
- Produces: nothing new for later tasks — this is a leaf wiring task.

- [ ] **Step 1: Write the failing test**

Add to `helpdesk.test.tsx`, inside the existing `describe('Ask screen (HDP-09 section 2)', ...)` block:

```tsx
it('shows Jatha thinking while a reply is pending, then success, then idle', async () => {
  let resolveReply!: (r: Partial<HelpdeskReply>) => void;
  const pending = new Promise<Partial<HelpdeskReply>>((r) => {
    resolveReply = r;
  });
  jest.useFakeTimers();
  jest.spyOn(helpdeskRepository, 'send').mockImplementation(async (a) => {
    if (a.type === 'start') return reply({ outcome: 'greeting', text: 'Hello.' });
    return reply(await pending);
  });
  await render(<AskScreen />);
  await screen.findByTestId('jatha-mascot'); // idle after greeting resolves

  fireEvent.changeText(screen.getByLabelText('Your question'), 'When is lunch?');
  fireEvent.press(screen.getByText('Send'));
  expect(screen.getByTestId('jatha-mascot').props.state).toBe('thinking');

  resolveReply({ text: 'Lunch is at 13:00.' });
  await screen.findByText('Lunch is at 13:00.');
  expect(screen.getByTestId('jatha-mascot').props.state).toBe('success');

  jest.advanceTimersByTime(1000);
  expect(screen.getByTestId('jatha-mascot').props.state).toBe('idle');
  jest.useRealTimers();
});

it('returns to idle on its own if typing stops without a send (eventId not yet loaded)', async () => {
  jest.useFakeTimers();
  jest.spyOn(helpdeskRepository, 'send').mockImplementation(async (a) =>
    reply(a.type === 'start' ? { outcome: 'greeting', text: 'Hello.' } : { text: 'unused' }),
  );
  await render(<AskScreen />);
  await screen.findByTestId('jatha-mascot');
  fireEvent.changeText(screen.getByLabelText('Your question'), 'partial question');
  expect(screen.getByTestId('jatha-mascot').props.state).toBe('listening');
  jest.advanceTimersByTime(1500);
  expect(screen.getByTestId('jatha-mascot').props.state).toBe('idle');
  jest.useRealTimers();
});
```

(If `JathaMascot` does not forward `state` as a readable prop on the rendered test node — RN Testing Library can read custom-component props directly on function components in this project's RNTL version; if it cannot, use `screen.getByTestId('jatha-mascot-thinking')`-style per-state testIDs instead, matching whichever convention Task 2's own test used.)

- [ ] **Step 2: Run test to verify it fails**

Run: `cd apps/mobile && npx jest helpdesk.test.tsx -t "Jatha thinking"`
Expected: FAIL — no `jatha-mascot` testID exists yet in `AskScreen`.

- [ ] **Step 3: Implement the wiring in `AskScreen`**

Add local state: `const [typing, setTyping] = useState(false)` and `const [justAnswered, setJustAnswered] = useState(false)`. Keep one `useRef<ReturnType<typeof setTimeout> | null>` each for the typing-debounce timer and the success-flash timer, clearing the previous one before scheduling a new one (Review Focus: rapid back-to-back sends). In the `TextField`'s `onChangeText`, alongside the existing `setMessage`, set `typing` true and (re)start a 1200ms timer that sets it false. After `send` resolves inside the existing `send` callback's `try` block (after `setTurns`), set `justAnswered` true and start a 900ms timer that sets it false; clear that timer in a `useEffect` cleanup (component-unmount safety per Review Focus). Derive:

```ts
const mascotState: JathaState = busy ? 'thinking' : justAnswered ? 'success' : typing ? 'listening' : 'idle';
```

(Real-app Jatha never shows `answering`: there is no real "a reply is currently being narrated" signal distinct from `success`/`idle`, so this plan does not fabricate one — `answering` stays implemented in the component for Task 4's static onboarding poses only.) Render `<JathaMascot state={mascotState} size={40} testID="jatha-mascot" />` beside the existing screen title in `Screen`'s header area (check `Screen`'s props in `@/components/ui/Screen` for a header-accessory/left-of-title slot; if none exists, add the mascot as the first child passed to `Screen`'s existing `title` row via whatever prop `Screen` already exposes for this, or, if `Screen` has no such slot, add one new optional `headerAccessory?: ReactNode` prop to `Screen` itself, rendered next to its title — document which approach was taken in the commit message). Add a small `AppText variant="caption"` status label next to it reading "Jatha · online" / "Jatha is listening" / "Jatha is thinking" / "Got it" per state, with `accessibilityLiveRegion="polite"` so the state is announced to screen readers (the mascot SVG itself stays `importantForAccessibility="no-hide-descendants"`, per Task 2).

- [ ] **Step 4: Run test to verify it passes**

Run: `cd apps/mobile && npx jest helpdesk.test.tsx -v`
Expected: PASS, including every pre-existing test in the file (no regressions).

- [ ] **Step 5: Run full typecheck, lint, and the whole mobile test suite**

Run: `cd apps/mobile && npm run typecheck && npm run lint && npm test`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/features/helpdesk apps/mobile/src/components/ui/Screen.tsx
git commit -m "feat: AskScreen shows a live Jatha mascot driven by real send/reply state"
```

---

### Task 4: Onboarding "seen" storage

**Files:**
- Create: `apps/mobile/src/features/onboarding/storage.ts`
- Test: `apps/mobile/src/features/onboarding/storage.test.ts`

**Interfaces:**
- Produces: `export async function hasSeenOnboarding(): Promise<boolean>`, `export async function markOnboardingSeen(): Promise<void>`, `export async function resetOnboarding(): Promise<void>` from `@/features/onboarding/storage`. `hasSeenOnboarding` resolves `false` (never blocks the redirect) if `AsyncStorage` throws.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/mobile/src/features/onboarding/storage.test.ts
import AsyncStorage from '@react-native-async-storage/async-storage';
import { hasSeenOnboarding, markOnboardingSeen, resetOnboarding } from './storage';

describe('onboarding storage', () => {
  afterEach(async () => {
    const keys = await AsyncStorage.getAllKeys();
    await AsyncStorage.multiRemove(keys.filter((k) => k.startsWith('isf:onboarding:')));
  });

  it('is unseen by default, seen after marking, unseen again after reset', async () => {
    expect(await hasSeenOnboarding()).toBe(false);
    await markOnboardingSeen();
    expect(await hasSeenOnboarding()).toBe(true);
    await resetOnboarding();
    expect(await hasSeenOnboarding()).toBe(false);
  });

  it('treats a storage read failure as unseen, never as a crash', async () => {
    jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('storage unavailable'));
    await expect(hasSeenOnboarding()).resolves.toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest src/features/onboarding/storage -v`
Expected: FAIL with "Cannot find module './storage'".

- [ ] **Step 3: Implement `storage.ts`**

Mirror `GuideCard.tsx`'s exact pattern: a `const KEY = 'isf:onboarding:seen';` single key (onboarding has no per-id variants, unlike guides), `hasSeenOnboarding` does `AsyncStorage.getItem(KEY).then((v) => v === '1').catch(() => false)`, `markOnboardingSeen` does `AsyncStorage.setItem(KEY, '1').catch(() => {})`, `resetOnboarding` does `AsyncStorage.removeItem(KEY).catch(() => {})`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest src/features/onboarding/storage -v`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/src/features/onboarding/storage.ts apps/mobile/src/features/onboarding/storage.test.ts
git commit -m "feat: onboarding seen/unseen storage, mirroring GuideCard's dismissal pattern"
```

---

### Task 5: Onboarding walkthrough screen

**Files:**
- Create: `apps/mobile/src/features/onboarding/steps.ts`
- Create: `apps/mobile/src/features/onboarding/OnboardingWalkthrough.tsx`
- Create: `apps/mobile/src/features/onboarding/onboardingWalkthrough.test.tsx`
- Create: `apps/mobile/app/onboarding.tsx`

**Interfaces:**
- Consumes: `JathaMascot`, `JathaState` (Task 2); `markOnboardingSeen` (Task 4); app's existing `Screen`, `AppText`, `Button` from `@/components/ui`; `useTheme` from `@/theme`; `router` from `expo-router`.
- Produces: `export function OnboardingWalkthrough(): JSX.Element` from `@/features/onboarding/OnboardingWalkthrough`, mounted at route `/onboarding`.

- [ ] **Step 1: Write `steps.ts`**

```ts
// apps/mobile/src/features/onboarding/steps.ts
import type { JathaState } from '@/components/mascot';

export interface OnboardingStep {
  key: 'home' | 'schedule' | 'pass' | 'helpdesk';
  mascotState: JathaState;
  title: string;
  body: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  { key: 'home', mascotState: 'answering', title: 'Your Home', body: "Your Home always shows what's happening right now, and what's next for you." },
  { key: 'schedule', mascotState: 'thinking', title: 'Schedule', body: 'Browse every day’s sessions here — I’ll flag the ones worth your time as “On now”.' },
  { key: 'pass', mascotState: 'success', title: 'Your Pass', body: 'Your Pass works offline — show this QR at any desk, even without signal.' },
  { key: 'helpdesk', mascotState: 'listening', title: 'Ask the help desk', body: 'Stuck on something? Ask me anytime — directions, shuttle times, food, anything else.' },
];
```

(This is not a step; it's the exact content, copied from the design-canvas `Onboarding.dc.html`, pinned here so the implementer does not improvise copy.)

- [ ] **Step 2: Write the failing tests**

```tsx
// apps/mobile/src/features/onboarding/onboardingWalkthrough.test.tsx
import { fireEvent, render, screen } from '@testing-library/react-native';
import { OnboardingWalkthrough } from './OnboardingWalkthrough';
import * as storage from './storage';

jest.mock('expo-router', () => ({ router: { replace: jest.fn() } }));

describe('OnboardingWalkthrough', () => {
  it('welcomes, steps through all 4 content steps, and ends with Get started', async () => {
    const marked = jest.spyOn(storage, 'markOnboardingSeen').mockResolvedValue();
    await render(<OnboardingWalkthrough />);
    expect(await screen.findByText("Hi, I'm Jatha.")).toBeTruthy();
    fireEvent.press(screen.getByText("Let's go"));
    expect(await screen.findByText('Your Home')).toBeTruthy();
    for (let i = 0; i < 3; i++) fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText('Ask the help desk')).toBeTruthy();
    fireEvent.press(screen.getByText('Next'));
    expect(await screen.findByText("That's the tour.")).toBeTruthy();
    fireEvent.press(screen.getByText('Get started'));
    expect(marked).toHaveBeenCalled();
  });

  it('marks onboarding seen on Skip from any step, not just on completion', async () => {
    const marked = jest.spyOn(storage, 'markOnboardingSeen').mockResolvedValue();
    await render(<OnboardingWalkthrough />);
    fireEvent.press(screen.getByText('Skip'));
    expect(marked).toHaveBeenCalled();
    expect(await screen.findByText("That's the tour.")).toBeTruthy();
  });
});
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest src/features/onboarding/onboardingWalkthrough -v`
Expected: FAIL with "Cannot find module './OnboardingWalkthrough'".

- [ ] **Step 4: Implement `OnboardingWalkthrough.tsx`**

Port the structure from the canvas's `Onboarding.dc.html` 1:1: local `step` state (`0` = welcome, `1..ONBOARDING_STEPS.length` = content steps, last = done), `next`/`back`/`skip` handlers (`skip` jumps straight to the done step), each step rendering a `JathaMascot` at the pose from `ONBOARDING_STEPS[step-1].mascotState` (or a fixed `idle` pose for welcome, `success` for done) plus the step's title/body in a speech-bubble-styled `View`, progress dots, and Back/Next/Get-started controls exactly as laid out in the canvas version (reuse its spacing/typography choices, expressed with this app's `useTheme()` tokens instead of literal hex). On reaching the done step by either path (`next()` past the last content step, or `skip()`), call `markOnboardingSeen()` once (guard with a ref so it only fires once even if the user mashes the button). `Get started`'s `onPress` calls `router.replace(roleHome(session.role))` — **not** a hardcoded route; this means `OnboardingWalkthrough` needs the current session's role, so read it via the same `useAuth()` hook `app/index.tsx` already uses, and import `roleHome` from `@/navigation/roles` (both already exist; no new auth plumbing).

- [ ] **Step 5: Write `app/onboarding.tsx`**

```tsx
import { OnboardingWalkthrough } from '@/features/onboarding/OnboardingWalkthrough';

export default function OnboardingRoute() {
  return <OnboardingWalkthrough />;
}
```

- [ ] **Step 6: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest src/features/onboarding -v`
Expected: PASS.

- [ ] **Step 7: Typecheck and lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint -- src/features/onboarding app/onboarding.tsx`
Expected: no errors.

- [ ] **Step 8: Commit**

```bash
git add apps/mobile/src/features/onboarding apps/mobile/app/onboarding.tsx
git commit -m "feat: first-login onboarding walkthrough, guided by Jatha"
```

---

### Task 6: Gate onboarding into the real sign-in flow, and add a replay entry point

**Files:**
- Modify: `apps/mobile/app/index.tsx`
- Modify: `apps/mobile/app/index.test.tsx` (create if it does not already exist — check first; `app/_layout.tsx` and `app/index.tsx` may currently be covered only by `authGate.test.tsx`, in which case add the new cases there instead of creating a new file)
- Modify: `apps/mobile/src/features/auth/components/ProfileScreen.tsx:158-173` (add "Replay the welcome tour" row)
- Modify: `apps/mobile/src/features/auth/authGate.test.tsx` (if that is where routing is actually tested — confirm by reading it first; add the two new cases there)

**Interfaces:**
- Consumes: `hasSeenOnboarding`, `resetOnboarding` (Task 4); `OnboardingWalkthrough`'s route `/onboarding` (Task 5).
- Produces: nothing for later tasks — this is the final leaf task of this plan.

- [ ] **Step 1: Write the failing test(s)**

Add to whichever file actually exercises `app/index.tsx`'s redirect (read `authGate.test.tsx` first to match its existing render/mock style exactly):

```tsx
it('sends a signed-in user who has not seen onboarding to /onboarding instead of their role home', async () => {
  jest.spyOn(onboardingStorage, 'hasSeenOnboarding').mockResolvedValue(false);
  // ...render the router at '/' with a signed-in session, as the existing tests in this file do...
  expect(await screen.findByText(/Hi, I'm Jatha/)).toBeTruthy();
});

it('sends a signed-in user who has already seen onboarding straight to their role home', async () => {
  jest.spyOn(onboardingStorage, 'hasSeenOnboarding').mockResolvedValue(true);
  // ...same signed-in render...
  // assert the existing role-home screen rendered, exactly as the file's current passing test already does
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest authGate -v` (or the correct file found in Step 1)
Expected: FAIL — `app/index.tsx` does not yet check onboarding state.

- [ ] **Step 3: Implement the gate**

`app/index.tsx` becomes async-aware: since `Redirect` needs a href synchronously, use a small local state (`const [dest, setDest] = useState<Href | null>(null)`) set in a `useEffect` that runs `hasSeenOnboarding()` when there is a session, redirecting to `/onboarding` if `false` and to `roleHome(session.role)` if `true` (or immediately to `/login` if there is no session, as today, no storage check needed). Render nothing (or the app's existing loading/splash convention, if one exists — check `app/_layout.tsx`) while `dest` is `null`. This preserves the existing no-session behavior exactly and only adds a branch for the signed-in case.

- [ ] **Step 4: Add the Profile "Replay the welcome tour" row**

In `ProfileScreen.tsx`, add a `ListRow` immediately after the existing "Show app tips again" row (same `swatch`/icon style family, e.g. `icon="sparkles-outline"`, `swatch="gold"`), whose `onPress` calls `resetOnboarding()` then `router.push('/onboarding' as Href)` — unlike "Show app tips again", this one navigates immediately (the walkthrough itself is the thing being shown, not a toast confirming it will appear later).

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest authGate -v` (and ProfileScreen's test file, if it has one — `grep -rl ProfileScreen apps/mobile/src --include=*.test.tsx`)
Expected: PASS.

- [ ] **Step 6: Run the full suite, typecheck, lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint && npm test`
Expected: all green, full suite, no regressions anywhere in the app.

- [ ] **Step 7: Commit**

```bash
git add apps/mobile/app/index.tsx apps/mobile/src/features/auth
git commit -m "feat: gate first login into the onboarding walkthrough; add replay entry on Profile"
```

---

## After this plan

Two follow-up plans cover the rest of the user's original request and should be written (same `writing-plans` process) once this one is reviewed and merged:

1. **`motion-rollout`** — apply `Appear`/`PressableScale`/the new `Skeleton` (not yet built; add it to that plan's foundation task, since nothing in *this* plan needed it) across the remaining real screens: all role dashboards, Schedule, Tasks (volunteer/lead), the registration desk scanner, and the ~35 admin-panel routes. Given the size, that plan should group tasks by role/feature folder rather than by individual screen, and its File Structure section is where `ParallaxHeader` and any page-transition `Stack.Screen` option changes belong.
2. **`bug-audit-and-release-gate`** — after the rollout lands, run `npm run lint`, `npm run typecheck`, `npm test`, and `npm run bundle:check` across the whole `apps/mobile` workspace (and the repo's other workspaces, per the root `package.json` fan-out), triage every finding, fix with new regression tests where the fix is behavioral, and do a final clean run of all four gates before calling the branch done.
