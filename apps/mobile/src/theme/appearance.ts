import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Light or dark palette, follow the phone, or follow the sky: the Daylight palette by day and the
 * Forest-night palette after dusk in IST (canvas "Forest night: startup home after dark").
 */
export type Appearance = 'sky' | 'light' | 'dark' | 'system';

const KEY = 'isf:appearance';

/** Follows the sky by default; any other choice under Profile → Appearance is remembered. */
let current: Appearance = 'sky';
const listeners = new Set<() => void>();

const isAppearance = (value: unknown): value is Appearance =>
  value === 'sky' || value === 'light' || value === 'dark' || value === 'system';

function update(next: Appearance) {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

/** Restores the saved choice; called once at start-up while the splash screen shows. */
export async function loadAppearance(): Promise<void> {
  try {
    const saved = await AsyncStorage.getItem(KEY);
    if (isAppearance(saved)) update(saved);
  } catch {
    // Storage unavailable: stay on the light palette.
  }
}

/** Switches the palette now and remembers the choice on this device. */
export function setAppearance(next: Appearance): void {
  update(next);
  AsyncStorage.setItem(KEY, next).catch(() => {});
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

const snapshot = () => current;

export const useAppearance = (): Appearance => useSyncExternalStore(subscribe, snapshot, snapshot);

/**
 * After dusk and before dawn in IST, by the woven sky's own keyframes: the stars are out (at least
 * 0.8 bright) from 19:12 until about 05:00.
 */
export function isAfterDark(now: Date = new Date()): boolean {
  const hour = (now.getUTCHours() + now.getUTCMinutes() / 60 + 5.5) % 24;
  return hour >= 19.2 || hour < 5;
}

/** A minute clock shared by every screen, only running while something listens. */
const darkListeners = new Set<() => void>();
let afterDark = isAfterDark();
let timer: ReturnType<typeof setInterval> | null = null;

const subscribeDark = (listener: () => void) => {
  darkListeners.add(listener);
  if (!timer) {
    afterDark = isAfterDark();
    timer = setInterval(() => {
      const next = isAfterDark();
      if (next !== afterDark) {
        afterDark = next;
        darkListeners.forEach((l) => l());
      }
    }, 60_000);
  }
  return () => {
    darkListeners.delete(listener);
    if (!darkListeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
};

/** Whether it is after dark in IST now (updates within a minute of dusk and dawn). */
export const useAfterDark = (): boolean =>
  useSyncExternalStore(
    subscribeDark,
    () => afterDark,
    () => afterDark,
  );
