import { fireEvent, render, screen } from '@testing-library/react-native';
import { AppErrorBoundary } from './AppErrorBoundary';

describe('AppErrorBoundary', () => {
  it('offers a retry and reassures that queued changes are kept', async () => {
    const retry = jest.fn(async () => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await render(<AppErrorBoundary error={new Error('boom')} retry={retry} />);
    expect(screen.getByText('Something went wrong')).toBeTruthy();
    expect(screen.getByText(/changes waiting to sync are kept/)).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(retry).toHaveBeenCalled();
  });
});
