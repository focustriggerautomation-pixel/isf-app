import { join } from 'path';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { act, renderRouter, screen, waitFor } from 'expo-router/testing-library';
import { authRepository } from '@/features/auth/repository';
import { MOCK_PASSWORD } from '@/features/auth/mockRepository';
import { lightColors } from '@/theme/colors';
import { TAB_BAR, withAlpha } from './TabsLayout';

const APP_DIR = join(__dirname, '../../app');

/** Finds every style object in a rendered tree carrying the given key, regardless of depth. */
function collectStyles(
  node: ReactTestRendererJSON | ReactTestRendererJSON[] | null,
  key: string,
): Record<string, unknown>[] {
  if (node == null) return [];
  if (Array.isArray(node)) return node.flatMap((n) => collectStyles(n, key));
  const found: Record<string, unknown>[] = [];
  const style = node.props?.style as Record<string, unknown> | Record<string, unknown>[] | undefined;
  const styles = Array.isArray(style) ? style : style ? [style] : [];
  for (const s of styles) {
    if (s && key in s) found.push(s);
  }
  const childNodes = (node.children ?? []).filter((c): c is ReactTestRendererJSON => typeof c !== 'string');
  found.push(...collectStyles(childNodes, key));
  return found;
}

describe('RoleTabsLayout floating tab bar (canvas "Tab bar")', () => {
  afterEach(async () => {
    await act(() => authRepository.signOut());
  });

  it('floats a frosted ivory pill with a gold hairline above the bottom edge', async () => {
    await act(() => authRepository.signIn('desk@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/scan' });
    await waitFor(() => expect(screen).toHavePathname('/scan'));

    const tree = screen.toJSON();
    const bar = collectStyles(tree, 'position').find((s) => s.position === 'absolute' && s.height === TAB_BAR.height);
    expect(bar).toMatchObject({ left: TAB_BAR.side, right: TAB_BAR.side, bottom: TAB_BAR.bottom });

    const pill = collectStyles(tree, 'borderRadius').find((s) => s.borderRadius === TAB_BAR.radius);
    expect(pill).toMatchObject({
      borderColor: lightColors.tabBarBorder,
      backgroundColor: withAlpha(lightColors.tabBar, 0.86),
    });
  });

  it('stitches ember under the active tab only, and keeps 48-point targets', async () => {
    await act(() => authRepository.signIn('desk@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/scan' });
    await waitFor(() => expect(screen).toHavePathname('/scan'));

    const stitches = screen.getAllByTestId('tab-bar-active-underline', { includeHiddenElements: true });
    expect(stitches).toHaveLength(1);
    const knots = collectStyles(screen.toJSON(), 'backgroundColor').filter(
      (s) => s.backgroundColor === lightColors.ember && s.width === 4,
    );
    expect(knots).toHaveLength(3);

    // The library merges tabBarItemStyle into each item; the 48-point minimum must be there.
    const items = collectStyles(screen.toJSON(), 'minHeight').filter((s) => s.minHeight === 48);
    expect(items.length).toBeGreaterThan(0);
  });

  it('gives the pass the centre seat as a medal for visitors', async () => {
    await act(() => authRepository.signIn('visitor@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/home' });
    await waitFor(() => expect(screen).toHavePathname('/home'));
    // The library keeps a focused and an unfocused copy of each icon for its crossfade.
    expect(screen.getAllByTestId('tab-bar-pass-medal', { includeHiddenElements: true }).length).toBeGreaterThan(0);
  });

  it('gives staff no medal', async () => {
    await act(() => authRepository.signIn('desk@demo.isf.local', MOCK_PASSWORD));
    await renderRouter(APP_DIR, { initialUrl: '/scan' });
    await waitFor(() => expect(screen).toHavePathname('/scan'));
    expect(screen.queryByTestId('tab-bar-pass-medal', { includeHiddenElements: true })).toBeNull();
  });
});
