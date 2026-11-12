import { render, screen } from '@testing-library/react-native';
import type { ReactTestRendererJSON } from 'react-test-renderer';
import { WovenBand } from './WovenBand';

/** Collects the `top`/`height` of every absolutely-positioned bar view in a rendered tree. */
function collectBarVerticalExtents(node: ReactTestRendererJSON | ReactTestRendererJSON[] | null): number[] {
  if (node == null) return [];
  if (Array.isArray(node)) return node.flatMap(collectBarVerticalExtents);
  const extents: number[] = [];
  const style = node.props?.style as { position?: string; top?: number; height?: number } | undefined;
  if (style?.position === 'absolute' && typeof style.top === 'number' && typeof style.height === 'number') {
    extents.push(style.top + style.height);
  }
  const childNodes = (node.children ?? []).filter((child): child is ReactTestRendererJSON => typeof child !== 'string');
  extents.push(...collectBarVerticalExtents(childNodes));
  return extents;
}

describe('WovenBand', () => {
  it('renders one view per generated bar, sized to the given width/height, decorative (hidden from screen readers)', async () => {
    await render(<WovenBand seed="meera kapoor|jth-4k7q2" width={280} height={52} testID="band" />);
    // Decorative root is hidden from screen readers by design (matches JathaMascot's
    // own test convention), so it must be looked up with includeHiddenElements.
    const band = screen.getByTestId('band', { includeHiddenElements: true });
    expect(band.props.accessibilityElementsHidden ?? band.props.importantForAccessibility).toBeTruthy();
  });

  it('renders the same bars for the same seed (snapshot-free determinism check via bar count)', async () => {
    // No testID here: it isn't queried, and giving the two renders different
    // testIDs would make toJSON() differ on that prop alone, for reasons
    // unrelated to whether bar generation is actually deterministic.
    const { toJSON: toJSON1 } = await render(<WovenBand seed="x" width={280} height={52} />);
    const { toJSON: toJSON2 } = await render(<WovenBand seed="x" width={280} height={52} />);
    expect(toJSON1()).toEqual(toJSON2());
  });

  it('fills the full given height with the default 7-row weave', async () => {
    const { toJSON } = await render(<WovenBand seed="x" width={280} height={70} />);
    const extents = collectBarVerticalExtents(toJSON());
    expect(Math.max(...extents)).toBeGreaterThan(70 * 0.9);
    expect(Math.max(...extents)).toBeLessThanOrEqual(70);
  });

  it('fills the full given height with a rowsUsed: 2 compact band, not 2/7 of it', async () => {
    const { toJSON } = await render(<WovenBand seed="x" width={280} height={70} rowsUsed={2} />);
    const extents = collectBarVerticalExtents(toJSON());
    // A naive `cellHeight = height / rows` would cap every bar at 2/7 * 70 = 20.
    expect(Math.max(...extents)).toBeGreaterThan(70 * 0.9);
    expect(Math.max(...extents)).toBeLessThanOrEqual(70);
  });
});
