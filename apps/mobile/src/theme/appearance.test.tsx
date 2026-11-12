import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { isAfterDark, loadAppearance, setAppearance, useTheme } from '@/theme';
import { darkColors, lightColors } from './colors';

beforeEach(async () => {
  await act(async () => setAppearance('light'));
  await AsyncStorage.clear();
});

describe('appearance', () => {
  it('starts light and switches the palette as soon as dark is chosen', async () => {
    const { result } = await renderHook(() => useTheme());
    expect(result.current.isDark).toBe(false);
    expect(result.current.colors).toBe(lightColors);

    await act(async () => setAppearance('dark'));
    expect(result.current.isDark).toBe(true);
    expect(result.current.colors).toBe(darkColors);
  });

  it('follows the phone when set to match it (light in tests)', async () => {
    const { result } = await renderHook(() => useTheme());
    await act(async () => setAppearance('system'));
    expect(result.current.isDark).toBe(false);
  });

  it('remembers the choice on the device and restores it at start-up', async () => {
    await act(async () => setAppearance('dark'));
    expect(await AsyncStorage.getItem('isf:appearance')).toBe('dark');

    await act(async () => setAppearance('light'));
    await AsyncStorage.setItem('isf:appearance', 'dark');
    const { result } = await renderHook(() => useTheme());
    await act(() => loadAppearance());
    expect(result.current.isDark).toBe(true);
  });

  it('ignores an unknown saved value', async () => {
    await AsyncStorage.setItem('isf:appearance', 'sepia');
    const { result } = await renderHook(() => useTheme());
    await act(() => loadAppearance());
    expect(result.current.isDark).toBe(false);
  });
});

describe('follow the sky (canvas "Forest night")', () => {
  it('is after dark from 19:12 IST until 05:00 IST', () => {
    const ist = (hhmm: string) => new Date(`2026-12-18T${hhmm}:00+05:30`);
    expect(isAfterDark(ist('19:11'))).toBe(false);
    expect(isAfterDark(ist('19:12'))).toBe(true);
    expect(isAfterDark(ist('23:30'))).toBe(true);
    expect(isAfterDark(ist('04:59'))).toBe(true);
    expect(isAfterDark(ist('05:00'))).toBe(false);
    expect(isAfterDark(ist('12:00'))).toBe(false);
  });

  it('shows the forest night palette after dusk and daylight by day', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date('2026-12-18T21:00:00+05:30'));
      await act(async () => setAppearance('sky'));
      const night = await renderHook(() => useTheme());
      expect(night.result.current.isDark).toBe(true);
      night.unmount();

      jest.setSystemTime(new Date('2026-12-18T10:00:00+05:30'));
      // The shared clock re-reads the hour when the first screen subscribes again.
      const day = await renderHook(() => useTheme());
      expect(day.result.current.isDark).toBe(false);
      day.unmount();
    } finally {
      jest.useRealTimers();
    }
  });
});
