# Ikat Weave Utility, Premium Tab Bar & Hero Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bring the first, well-bounded slice of the approved canvas redesign (claude.ai/artifact/3qvpZxsi4F1NAipUwupx2j) into the real app: a reusable "ikat weave" generator ported faithfully from the canvas's Loom/Investor-pass algorithm, a premium tab bar every role sees, and that weave used to dress up the two real screens closest to canvas-ready — Sign-in's hero and the event Pass's QR frame.

**Architecture:** One pure, seeded, deterministic generator function (`weaveBars`) is the shared primitive, ported line-for-line from the canvas's FNV-1a + mulberry32 algorithm so the same name+reference-code always weaves the same pattern a user would recognize from the canvas. A thin `WovenBand` presentational component turns that function's output into absolutely-positioned `View`s. The tab bar change is navigator-level (one file, `TabsLayout.tsx`, reaches every role at once) and uses a semi-transparent background + gradient, not a new native blur dependency, to ship without a new native build. Sign-in and Pass are each a small, additive change to an already-solid real screen — no new data, no new navigation, no API changes.

**Tech Stack:** React Native (Expo Router), TypeScript, existing deps only (no new npm packages) — `react-native-svg` for the gradient-ish tab bar backdrop if needed, otherwise plain `View`/`LinearGradient`-equivalent via `expo-linear-gradient` (check it's a dependency before using it; if not, use a layered semi-transparent `View` instead, see Task 3). Jest + `@testing-library/react-native`, Vitest for `packages/shared` if the weave utility ends up there (it won't — see File Structure).

**Spec:** This plan's spec is the canvas boards it ports from, plus a gap analysis run against the real app before this plan was written. Two decisions were made before writing this plan:
1. The user confirmed (explicit question, explicit answer): investors get a **visually distinct** home screen, matching the canvas's `InvestorHome.dc.html` — but that is a separate, larger rebuild and is **out of scope for this plan**, written as a follow-up plan once this one lands.
2. The canvas's `Loom.dc.html` ("the Loom" — an investor's first-sign-in reveal) is confirmed pure net-new with no real equivalent, and on inspection is far bigger than first assumed: beyond the ikat weave, it also weaves a bespoke pixel-art ISF logo, GIET seal, and landscape illustration from ~1500 hardcoded coordinate bars. **That full reveal sequence is out of scope for this plan too** — only its reusable ikat-weave sub-algorithm (the part shared with `InvestorPass.dc.html`) is built here. The Loom's logo/seal/landscape weave is its own, much bigger, future plan.

Gap analysis findings this plan acts on (verified by reading both the canvas files and the real code, not assumed):
- Real `LoginScreen.tsx` (`apps/mobile/src/features/auth/components/LoginScreen.tsx`) already has the right bones (`BrandMark`, `HeroPill`, `HeroMeta`, `PartnerLogos`, real event data). Gaps: its hero background is theme-adaptive (`colors.hero`, light-mode `mint50`) instead of the canvas's fixed dark forest; no woven strip at the hero's foot.
- Real `PassScreen.tsx` (`apps/mobile/src/features/registrations/components/PassScreen.tsx`) already has a real, functional QR (`react-native-qrcode-svg`) — the canvas's `InvestorPass.dc.html` draws its own fake decorative QR pattern purely for the static mockup; **do not port that part**, only the woven band that frames it.
- Real `TabsLayout.tsx` (`apps/mobile/src/navigation/TabsLayout.tsx`, 70 lines) is one shared component for every role — confirmed the highest-leverage, lowest-risk change available (one file, every role benefits).
- Real `theme/colors.ts` already has every color this plan needs (`forest900`, `gold400`, `gold500`, `terracottaCta`, `ivory50`) — no new tokens required.

## Global Constraints

- No new npm dependencies without checking first (Task 3 must confirm `expo-linear-gradient` is or isn't already a dependency before using it; the gap analysis did not confirm this).
- `weaveBars` must be **pure and deterministic**: same `seed` string in → byte-identical bars out, every call, no `Math.random()`, no module-level mutable state. This is load-bearing: the canvas's whole point is that a delegate recognizes "their" weave reliably.
- Do not touch `PassScreen.tsx`'s QR generation, `usePassToken`, or any registrations data/API — this plan only adds a decorative frame around the existing, working QR.
- Do not touch `LoginScreen.tsx`'s form logic, `useAuth`, `signIn`, or `useZodForm` — only the hero's visual treatment.
- `npm run typecheck`, `npm run lint`, and the existing Jest suite (apps/mobile) must stay green after every task.
- Every new animation (hero fade-in, any) must check the existing `useReducedMotion()` hook (`apps/mobile/src/components/ui/useReducedMotion.ts`, already built) and render a static end state when reduced motion is on.

## Review Focus

- **A name or reference code with unusual characters** (emoji, very long string, empty string): `weaveBars`'s `seed`/FNV-1a hashing must not throw — `charCodeAt` on any JS string is always safe, but a test should still cover an empty string and a very long one, since the grid-generation loop count depends on `cols`/`rows`, not the seed's length.
- **Reduced motion on**: the Sign-in hero's fade-in (if one is added) must render immediately at full opacity, not get stuck invisible waiting for an animation that reduced-motion skips.
- **Pass screen before approval / before the QR token loads**: `PassScreen.tsx` already branches on `r.status !== 'approved'` and `token.data` being null — the woven band must only wrap the QR in the branch where it actually renders, not appear floating with no QR behind it in the empty/loading states.
- **Tab bar on a 360dp-wide phone with 5 tabs** (the existing code comment at `TabsLayout.tsx:36` flags this exact constraint): the frosted background and any new hairline/underline must not shrink tap targets below `minTouchTarget` or cause the 5-tab row to wrap/truncate.
- **Two different real users signing in back to back on the same device** (shared device at a registration desk): the hero's woven strip is derived from whichever event/brand constant it's seeded with (not per-user, since Sign-in happens before anyone is identified) — confirm Task 4 seeds it from something stable (e.g. the event id), not from stale state left behind by a previous session.

---

### Task 1: `weaveBars` — the ikat weave generator

**Files:**
- Create: `apps/mobile/src/components/motifs/weave.ts`
- Test: `apps/mobile/src/components/motifs/weave.test.ts`

**Interfaces:**
- Produces: `export interface WeaveBar { x: number; y: number; w: number; h: number; color: string }` and `export function weaveBars(opts: { seed: string; cols?: number; rows?: number; cellWidth: number; cellHeight: number; rowsUsed?: number; palette?: readonly string[] }): WeaveBar[]`. Defaults: `cols = 5`, `rows = 7`, `rowsUsed = rows` (InvestorPass.dc.html's band uses `rowsUsed: 2` to show only the first two rows at a wider cell size), `palette = ['#E87042', '#D6B25E', '#FCFBF8', '#C25E38', '#8FCFB4']` (the canvas's exact palette — ember, gold, ivory, terracotta, mint). Task 2 consumes this directly.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/mobile/src/components/motifs/weave.test.ts
import { weaveBars } from './weave';

describe('weaveBars', () => {
  it('is deterministic: the same seed always produces byte-identical bars', () => {
    const a = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    const b = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    expect(a).toEqual(b);
  });

  it('produces a different pattern for a different seed', () => {
    const a = weaveBars({ seed: 'meera kapoor|jth-4k7q2', cellWidth: 56, cellHeight: 52 });
    const b = weaveBars({ seed: 'arjun das|jth-9x1p3', cellWidth: 56, cellHeight: 52 });
    expect(a).not.toEqual(b);
  });

  it('every bar stays within the cols x cellWidth / rows x cellHeight canvas', () => {
    const bars = weaveBars({ seed: 'x', cellWidth: 56, cellHeight: 52 });
    for (const b of bars) {
      expect(b.x).toBeGreaterThanOrEqual(-10); // jitter can push a bar slightly past a cell's edge, never far
      expect(b.x + b.w).toBeLessThanOrEqual(5 * 56 + 10);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.y + b.h).toBeLessThanOrEqual(7 * 52);
      expect(['#E87042', '#D6B25E', '#FCFBF8', '#C25E38', '#8FCFB4', '#081A14']).toContain(b.color);
    }
  });

  it('rowsUsed limits generation to a prefix of rows, for a compact band (InvestorPass usage)', () => {
    const full = weaveBars({ seed: 'x', cellWidth: 70, cellHeight: 44 });
    const band = weaveBars({ seed: 'x', cellWidth: 70, cellHeight: 44, rowsUsed: 2 });
    expect(band.every((b) => b.y < 2 * 44)).toBe(true);
    expect(full.some((b) => b.y >= 2 * 44)).toBe(true);
  });

  it('handles an empty seed and a very long seed without throwing', () => {
    expect(() => weaveBars({ seed: '', cellWidth: 56, cellHeight: 52 })).not.toThrow();
    expect(() => weaveBars({ seed: 'x'.repeat(5000), cellWidth: 56, cellHeight: 52 })).not.toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' src/components/motifs/weave`
Expected: FAIL with "Cannot find module './weave'".

(This worktree may hit the same pre-existing `jest.config.js` `testMatch` path quirk documented in the previous plan's ledger — a bare `npm test`/`npx jest <pattern>` silently reports "No tests found, exiting with code 0" in a nested worktree path. Always use the explicit `--testMatch` override shown above. Check this at the start of the task and note in the report whether it reproduced here.)

- [ ] **Step 3: Implement `weaveBars`**

Port this exact algorithm from the canvas (`Loom.dc.html:85-103`, `InvestorPass.dc.html:95-108` — both are the same algorithm, Pass just calls it with `rowsUsed: 2` and a wider `cellWidth`):

1. FNV-1a hash: `let h = 2166136261; for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0;`
2. mulberry32 PRNG seeded from that hash: given `a` (the hash, as a mutable closure variable), each call does `a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296;`
3. Grid: `half = Math.ceil(cols / 2)` columns of cells are randomly generated (`r() < 0.16` → empty cell; otherwise `{ color: palette[floor(r() * palette.length)], accent: r() < 0.5 ? palette[floor(r() * palette.length)] : null }`), then mirrored into the remaining columns (`row[x] = row[cols - 1 - x]` for `x >= half`), for `rowsUsed` rows (not all `rows` — generate only as many grid rows as will be used, but **consume the same number of `r()` calls per cell regardless**, so a `rowsUsed: 2` band and the first 2 rows of a full 7-row weave draw from the same random sequence and look identical — verify this against the canvas: both `Loom.dc.html` and `InvestorPass.dc.html` call `r()` through the exact same per-cell sequence, just for a different `rows` count, which is how the Pass shows literally the Loom's first two rows).
4. Weft bars per cell: width fractions `W = [0.24, 0.52, 0.8, 1, 0.8, 0.52, 0.24]` (7 sub-bars stacked per cell, `bh = cellHeight / 7`), each with a small random jitter (`(r() - 0.5) * 5`, one `r()` draw per sub-bar position up front, same order as the canvas), centered on the cell's x-center, colored with the cell's base color.
5. Accent bars: when a cell has an `accent` color different from its base, add 3 narrower bars (width fractions `[0.12, 0.26, 0.12]`) at sub-bar rows 2-4, colored `#081A14` (forest-night) — matches the canvas's "eye" accent.
6. Round every coordinate to 1 decimal place (`Math.round(n * 10) / 10`), matching the canvas's `f()` helper — not load-bearing for correctness, but keeps output diffs small if ever compared against canvas output directly.

Do not port the canvas's `delay`/wipe-reveal-animation math (`Loom.dc.html:88-90`, the `dir`/`d` fields) — that drives the Loom's big reveal sequence, out of scope here. `WeaveBar` has no `dir`/`delay` fields.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' src/components/motifs/weave`
Expected: PASS, all 5 cases.

- [ ] **Step 5: Typecheck and lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint -- src/components/motifs/weave.ts src/components/motifs/weave.test.ts`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/components/motifs/weave.ts apps/mobile/src/components/motifs/weave.test.ts
git commit -m "feat: add weaveBars, the seeded ikat weave generator ported from the design canvas"
```

---

### Task 2: `WovenBand` component

**Files:**
- Create: `apps/mobile/src/components/motifs/WovenBand.tsx`
- Test: `apps/mobile/src/components/motifs/wovenBand.test.tsx`

**Interfaces:**
- Consumes: `weaveBars`, `WeaveBar` from `./weave` (Task 1).
- Produces: `export function WovenBand(props: { seed: string; width: number; height: number; cols?: number; rows?: number; rowsUsed?: number; style?: StyleProp<ViewStyle>; testID?: string }): JSX.Element` from `@/components/motifs` (add to the existing barrel, check `apps/mobile/src/components/motifs/index.ts` for its current export style and match it). Tasks 4 and 5 consume this.

- [ ] **Step 1: Write the failing tests**

```tsx
// apps/mobile/src/components/motifs/wovenBand.test.tsx
import { render, screen } from '@testing-library/react-native';
import { WovenBand } from './WovenBand';

describe('WovenBand', () => {
  it('renders one view per generated bar, sized to the given width/height, decorative (hidden from screen readers)', async () => {
    await render(<WovenBand seed="meera kapoor|jth-4k7q2" width={280} height={52} testID="band" />);
    const band = screen.getByTestId('band');
    expect(band.props.accessibilityElementsHidden ?? band.props.importantForAccessibility).toBeTruthy();
  });

  it('renders the same bars for the same seed (snapshot-free determinism check via bar count)', async () => {
    const { toJSON: toJSON1 } = await render(<WovenBand seed="x" width={280} height={52} testID="a" />);
    const { toJSON: toJSON2 } = await render(<WovenBand seed="x" width={280} height={52} testID="b" />);
    expect(toJSON1()).toEqual(toJSON2());
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' src/components/motifs/wovenBand`
Expected: FAIL with "Cannot find module './WovenBand'".

- [ ] **Step 3: Implement `WovenBand`**

A `View` sized `{ width, height, overflow: 'hidden' }`, decorative (`pointerEvents="none"`, `accessibilityElementsHidden`, `importantForAccessibility="no-hide-descendants"`, matching the exact pattern already established by `JathaMascot.tsx` in this codebase — reuse that pattern, don't invent a new one), containing one absolutely-positioned `View` per bar from `weaveBars({ seed, cols, rows, cellWidth: width / (cols ?? 5), cellHeight: height / (rows ?? 7) / ((rows ?? 7) / (rowsUsed ?? rows ?? 7)), rowsUsed })` — work out the exact cell-size arithmetic so the band always fills exactly `width x height` regardless of `rowsUsed` (the Pass's 2-row band must still span the full given height, not 2/7 of it); each bar `View` gets `{ position: 'absolute', left: bar.x, top: bar.y, width: bar.w, height: bar.h, backgroundColor: bar.color, borderRadius: 1 }`. No animation in this component — static weave only (the canvas's wipe-reveal is explicitly out of scope, see plan header).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' src/components/motifs/wovenBand`
Expected: PASS.

- [ ] **Step 5: Typecheck and lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint -- src/components/motifs`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/components/motifs/WovenBand.tsx apps/mobile/src/components/motifs/wovenBand.test.tsx apps/mobile/src/components/motifs/index.ts
git commit -m "feat: add WovenBand, a presentational wrapper around weaveBars"
```

---

### Task 3: Premium tab bar

**Files:**
- Modify: `apps/mobile/src/navigation/TabsLayout.tsx`
- Test: check for an existing test file first (`find apps/mobile/src/navigation -name "*.test.*"` — the brief's author did not find one covering `TabsLayout.tsx` specifically; if none exists, add `apps/mobile/src/navigation/TabsLayout.test.tsx`; if one exists, add to it)

**Interfaces:**
- Consumes: nothing new.
- Produces: nothing new for later tasks — this task is a leaf, self-contained visual change.

- [ ] **Step 1: Check for `expo-linear-gradient`**

Run: `grep expo-linear-gradient apps/mobile/package.json`. If present, use it for a subtle two-stop gradient background (near-opaque `colors.tabBar` fading to fully opaque at the bottom edge). If absent, do **not** add it — use a plain semi-transparent `backgroundColor` (e.g. `colors.tabBar` at ~92% opacity, expressed as an rgba string derived from the existing token — check `theme/colors.ts` for whether tokens are already hex strings you can append alpha to, or whether there's a helper; if neither, hardcode the one derived rgba value with a comment explaining it approximates `colors.tabBar` at reduced opacity) layered under the existing bar. Record which path was taken in the report — this is a real environment-dependent branch, not a style preference.

- [ ] **Step 2: Write the failing test**

```tsx
// apps/mobile/src/navigation/TabsLayout.test.tsx (new, or appended to an existing file — see Files above)
// Exact test shape depends on how TabsLayout is currently tested (it renders through expo-router's
// Tabs, which needs a router context). Find the nearest existing test that renders a (tabs) screen
// group (e.g. one of the role groups' own tests) and copy its render setup. The assertion: the tab
// bar's container carries the new gold hairline color and the new background treatment — assert on
// a stable, queryable prop (e.g. a testID you add to the bar's background view) rather than a brittle
// style-object deep-equal.
```

(This step is intentionally left to the implementer's judgment on exact mechanics — the right test harness for an Expo Router `Tabs` screen isn't fixed by this plan; find and follow the nearest existing precedent in this codebase rather than inventing a new one.)

- [ ] **Step 3: Implement the tab bar changes**

In `TabsLayout.tsx`'s `screenOptions.tabBarStyle` (currently `TabsLayout.tsx:28-35`): add a `borderTopColor: colors.accent` (the existing gold token, replacing the current `colors.border` hairline — confirm `colors.accent` resolves to gold in both light/dark palettes per `theme/colors.ts:147,202`, it does) at `borderTopWidth: 1.5`, and the background treatment from Step 1. Add a small ember (`colors.cta`) underline beneath the active tab's label — the existing `tabBarIcon` render prop (`TabsLayout.tsx:49-61`) already receives `focused`; add a sibling `tabBarLabel` or extend the icon's wrapping `View` with a thin `{ position: 'absolute', bottom: -spacing.xs, height: 2, width: '60%', backgroundColor: colors.cta, borderRadius: 1 }` indicator view rendered only when `focused`, alongside (not replacing) the existing pill-behind-icon treatment, since removing the pill changes an established, probably-expected interaction pattern beyond what's asked here. Do not change `PILL` size, `minTouchTarget`, or anything in the 360dp-width Review Focus constraint.

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' TabsLayout`
Expected: PASS.

- [ ] **Step 5: Run the full suite, typecheck, lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx'`
Expected: all green, no regressions (every role's tab navigation still renders).

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/navigation/TabsLayout.tsx apps/mobile/src/navigation/TabsLayout.test.tsx
git commit -m "feat: premium tab bar — gold hairline and active-tab underline, every role"
```

---

### Task 4: Sign-in hero polish

**Files:**
- Modify: `apps/mobile/src/features/auth/components/LoginScreen.tsx`

**Interfaces:**
- Consumes: `WovenBand` from `@/components/motifs` (Task 2).
- Produces: nothing for later tasks.

- [ ] **Step 1: Write the failing test**

Check `apps/mobile/src/features/auth` for an existing `LoginScreen` test (e.g. inside `authGate.test.tsx` or a dedicated file — the previous plan's Task 6 already read `authGate.test.tsx`'s general shape). Add a case asserting the hero's woven band renders (query by a testID you add, e.g. `login-hero-weave`) and that the hero background is the fixed dark-forest value regardless of the device's light/dark setting (if the test harness can toggle color scheme; if not, assert the hero `Card`'s background prop/style is the literal forest color, not `colors.hero`).

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' <the file from Step 1>`
Expected: FAIL — no `login-hero-weave` testID exists yet.

- [ ] **Step 3: Implement the hero polish**

In `LoginScreen.tsx`'s hero `Card` (currently `LoginScreen.tsx:58-80`): change the hero to always render on a fixed dark-forest background (`colors.surface` in dark mode already resolves near this per `theme/colors.ts:188`; for a brand-identity color independent of system theme, same ruling as `JathaMascot`'s fixed colors — use the literal forest900 value `#0d281e` directly, with a one-line comment noting this is a fixed brand hero, not theme-adaptive, same precedent as the Jatha mascot) and set text/icon tones that read on dark (the existing `HeroPill`/`HeroMeta`/`BrandMark` components likely already have an `onHero`-style prop path for dark hero rendering — check `theme/colors.ts`'s `onHero`/`onHeroMuted`/`onHeroAccent` tokens, which exist for exactly this; use those for text inside the hero, not the plain `text`/`textMuted` tokens). Add a `WovenBand` strip along the hero's bottom edge (replacing or alongside the existing `TempleBorder`, Reviewer's call which reads better — don't remove `TempleBorder` without a specific reason, these can coexist as the canvas layers multiple motifs too), seeded from the event's stable id (`event.data?.id ?? 'isf-startup-jathara'`, never a signed-in user's identity — Sign-in has no signed-in user yet, see Review Focus), sized to the hero's width and ~14-18px tall. Wrap the new band in the `useReducedMotion()` check only if an entrance animation is added — the band itself has no animation (Task 2 builds no animation into `WovenBand`), so this only applies if the implementer adds a fade-in; if no animation is added, skip the reduced-motion plumbing entirely (nothing to gate).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' <the file from Step 1>`
Expected: PASS, plus every pre-existing test in that file still passing.

- [ ] **Step 5: Run the full suite, typecheck, lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx'`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/features/auth
git commit -m "feat: Sign-in hero gets the fixed dark-forest treatment and a woven band"
```

---

### Task 5: Investor Pass woven frame

**Files:**
- Modify: `apps/mobile/src/features/registrations/components/PassScreen.tsx`
- Test: check for an existing `PassScreen` test file under `apps/mobile/src/features/registrations`; add to it or create one following that folder's existing convention.

**Interfaces:**
- Consumes: `WovenBand` from `@/components/motifs` (Task 2).
- Produces: nothing for later tasks — final task of this plan.

- [ ] **Step 1: Write the failing test**

Add a case to the registrations feature's existing test file (find it first — do not assume a path) asserting the woven frame renders only in the branch where the real QR renders (`r.status === 'approved' && token.data` truthy — see `PassScreen.tsx:27-45`), and does not render in the "no registration yet" / "not approved yet" / loading / unavailable branches (Review Focus item).

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' <the file from Step 1>`
Expected: FAIL.

- [ ] **Step 3: Implement the woven frame**

Wrap the existing QR `View` (`PassScreen.tsx:38-45`) with a `WovenBand`-framed container: render the band as a background layer behind/around the white QR tile (the canvas's `InvestorPass.dc.html` shows the weave as a border/frame around the QR card, 2 rows tall, `cellWidth: 70, cellHeight: 44` scaled to the real tile's size — adjust proportionally to the real QR's `size={240}` plus padding), seeded from `r.referenceCode` and `r.fullName` (matching the canvas's `name`/`refCode` seed exactly — same two real values this screen already has in scope, no new data fetch). Do not change the QR's own props, colors, or the `colors.logoTile` white background behind it — the QR must stay maximum-contrast black-on-white regardless of this decorative addition (Global Constraint).

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd apps/mobile && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx' <the file from Step 1>`
Expected: PASS, plus every pre-existing test in that file still passing.

- [ ] **Step 5: Run the full suite, typecheck, lint**

Run: `cd apps/mobile && npm run typecheck && npm run lint && npx jest --testMatch='**/src/**/*.test.ts' --testMatch='**/src/**/*.test.tsx'`
Expected: all green.

- [ ] **Step 6: Commit**

```bash
git add apps/mobile/src/features/registrations
git commit -m "feat: Investor Pass QR gets a woven ikat frame, seeded from the delegate's own name and reference code"
```

---

## After this plan

Two things this plan deliberately left out, each their own future plan:
1. **Investor Home** — a real, distinct home screen for investors (next-session countdown, "now" timeline, woven sky), per the user's explicit confirmation that this should NOT just be a reskin of the shared `VisitorHomeScreen`. This is a genuine rebuild and should get its own spec/plan.
2. **The Loom** — the investor's first-sign-in reveal sequence. Confirmed pure net-new, and far larger than the ikat weave alone (it also weaves the ISF logo, the GIET seal, and a landscape illustration from ~1500 hardcoded coordinate bars in `Loom.dc.html`). This plan's `weaveBars`/`WovenBand` are reusable building blocks for it, but the logo/seal/landscape weave and the wipe-reveal animation sequence are unbuilt and should be scoped as their own plan once Investor Home exists for it to lead into.
