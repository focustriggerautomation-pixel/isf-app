import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { DAY_END, DAY_START, istHour } from './scene';

/** The sun rises to the current hour when the screen opens (canvas: 2.2 s, ease-out cubic). */
const INTRO_MS = 2200;
/** A tap glides the sun to the touched hour; letting go glides it home (canvas: 650 ms). */
const GLIDE_MS = 650;
/** How long a peek stays after the finger lifts, and after a screen-reader nudge. */
const HOME_AFTER_DRAG_MS = 1400;
const HOME_AFTER_NUDGE_MS = 3000;
/** The time label next to the sun shows briefly after the intro: a hint that the sky moves. */
const TEACH_MS = 1800;
/** The live clock ticks this often. */
const CLOCK_MS = 20_000;

const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);

const hourAt = (fraction: number) =>
  Math.round((DAY_START + Math.max(0, Math.min(1, fraction)) * (DAY_END - DAY_START)) * 12) / 12;

interface Glide {
  from: number;
  to: number;
  start: number;
  /** Ending the glide returns to the live clock. */
  home: boolean;
}

interface ClockState {
  /** Intro sunrise progress, 0 to 1. */
  intro: number;
  /** A peeked hour, or null for the live clock. */
  scrub: number | null;
  glide: Glide | null;
  dragging: boolean;
  teach: boolean;
}

type Action =
  | { type: 'intro'; k: number }
  | { type: 'teach'; on: boolean }
  | { type: 'grab'; fraction: number; now: number; still: boolean; at: number }
  | { type: 'drag'; fraction: number }
  | { type: 'release' }
  | { type: 'home'; now: number; still: boolean; at: number }
  | { type: 'nudge'; hours: number; now: number }
  | { type: 'glide'; value: number; done: boolean };

/** The hour drawn for a state: the peek, or the live hour as far as the sunrise has carried it. */
export function shownHour(state: Pick<ClockState, 'intro' | 'scrub'>, now: number): number {
  if (state.scrub !== null) return state.scrub;
  // Before 06:00 there is no sunrise to watch: the moon is simply where it is.
  return now < DAY_START ? now : DAY_START + (now - DAY_START) * easeOut(state.intro);
}

function reduce(state: ClockState, action: Action): ClockState {
  switch (action.type) {
    case 'intro':
      return { ...state, intro: action.k };
    case 'teach':
      return { ...state, teach: action.on };
    case 'grab': {
      const to = hourAt(action.fraction);
      return action.still
        ? { ...state, dragging: true, glide: null, scrub: to }
        : {
            ...state,
            dragging: true,
            glide: { from: shownHour(state, action.now), to, start: action.at, home: false },
          };
    }
    case 'drag':
      return { ...state, glide: null, scrub: hourAt(action.fraction) };
    case 'release':
      return { ...state, dragging: false };
    case 'home':
      if (state.dragging || state.scrub === null) return state;
      return action.still
        ? { ...state, scrub: null, glide: null }
        : { ...state, glide: { from: state.scrub, to: action.now, start: action.at, home: true } };
    case 'nudge': {
      const next = Math.round((shownHour(state, action.now) + action.hours) * 4) / 4;
      return { ...state, glide: null, scrub: Math.max(DAY_START, Math.min(DAY_END, next)) };
    }
    case 'glide':
      if (!state.glide) return state;
      return action.done
        ? { ...state, scrub: state.glide.home ? null : action.value, glide: null }
        : { ...state, scrub: action.value };
  }
}

export interface SkyClock {
  /** The hour drawn now (live, rising, or peeked). */
  hour: number;
  /** The real IST hour. */
  now: number;
  /** Someone is holding or has just moved the sky. */
  peeking: boolean;
  /** Show the time label by the sun. */
  showLabel: boolean;
  /** Finger down at a fraction (0–1) of the arc's width. */
  grab: (fraction: number) => void;
  /** Finger moved to a fraction of the arc. */
  drag: (fraction: number) => void;
  /** Finger lifted. */
  release: () => void;
  /** Screen readers: move by `hours` (±0.25), then return home. */
  nudge: (hours: number) => void;
}

/**
 * The sky's clock (canvas boards "Forest night" and "Investor home", live IST mode). Frames run only
 * while something moves: the intro sunrise and the glides. With reduced motion every move is instant.
 */
export function useSkyClock(reducedMotion: boolean): SkyClock {
  const [now, setNow] = useState(() => istHour());
  const [state, dispatch] = useReducer(reduce, { intro: 0, scrub: null, glide: null, dragging: false, teach: false });
  const homeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNow(istHour()), CLOCK_MS);
    return () => clearInterval(id);
  }, []);

  // Intro sunrise (skipped with reduced motion: the sun is simply at the hour).
  useEffect(() => {
    if (reducedMotion) return;
    let raf = 0;
    let start: number | null = null;
    let teachTimer: ReturnType<typeof setTimeout> | null = null;
    const step = (ts: number) => {
      if (start === null) start = ts;
      const k = Math.min(1, (ts - start) / INTRO_MS);
      dispatch({ type: 'intro', k });
      if (k < 1) raf = requestAnimationFrame(step);
      else {
        dispatch({ type: 'teach', on: true });
        teachTimer = setTimeout(() => dispatch({ type: 'teach', on: false }), TEACH_MS);
      }
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(raf);
      if (teachTimer) clearTimeout(teachTimer);
    };
  }, [reducedMotion]);

  // Glides.
  const glide = state.glide;
  useEffect(() => {
    if (!glide) return;
    let raf = 0;
    const step = (ts: number) => {
      const k = Math.min(1, (ts - glide.start) / GLIDE_MS);
      dispatch({ type: 'glide', value: glide.from + (glide.to - glide.from) * easeOut(k), done: k >= 1 });
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [glide]);

  useEffect(
    () => () => {
      if (homeTimer.current) clearTimeout(homeTimer.current);
    },
    [],
  );

  const goHome = useCallback(
    (ms: number) => {
      if (homeTimer.current) clearTimeout(homeTimer.current);
      homeTimer.current = setTimeout(
        () => dispatch({ type: 'home', now: istHour(), still: reducedMotion, at: performance.now() }),
        ms,
      );
    },
    [reducedMotion],
  );

  const grab = useCallback(
    (fraction: number) => {
      if (homeTimer.current) clearTimeout(homeTimer.current);
      dispatch({ type: 'grab', fraction, now: istHour(), still: reducedMotion, at: performance.now() });
    },
    [reducedMotion],
  );
  const drag = useCallback((fraction: number) => dispatch({ type: 'drag', fraction }), []);
  const release = useCallback(() => {
    dispatch({ type: 'release' });
    goHome(HOME_AFTER_DRAG_MS);
  }, [goHome]);
  const nudge = useCallback(
    (hours: number) => {
      dispatch({ type: 'nudge', hours, now: istHour() });
      goHome(HOME_AFTER_NUDGE_MS);
    },
    [goHome],
  );

  const hour = shownHour(reducedMotion ? { ...state, intro: 1 } : state, now);
  return {
    hour,
    now,
    peeking: state.scrub !== null,
    showLabel: state.dragging || state.teach,
    grab,
    drag,
    release,
    nudge,
  };
}
