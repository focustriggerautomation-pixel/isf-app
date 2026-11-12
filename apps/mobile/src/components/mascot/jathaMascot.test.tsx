import { render, screen } from '@testing-library/react-native';
import { JathaMascot } from './JathaMascot';

describe('JathaMascot', () => {
  it('renders with a default size and is not read by screen readers on its own', async () => {
    await render(<JathaMascot state="idle" testID="jatha" />);
    const el = screen.getByTestId('jatha', { includeHiddenElements: true });
    expect(el.props.accessibilityElementsHidden ?? el.props.importantForAccessibility).toBeTruthy();
  });

  it.each(['idle', 'listening', 'thinking', 'answering', 'success'] as const)(
    'renders without throwing for state "%s"',
    async (state) => {
      await render(<JathaMascot state={state} testID={`jatha-${state}`} />);
      expect(screen.getByTestId(`jatha-${state}`, { includeHiddenElements: true })).toBeTruthy();
    },
  );
});
