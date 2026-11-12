import { fireEvent, render, screen } from '@testing-library/react-native';
import { ReasonDialog } from './ReasonDialog';

const props = { title: 'Report blocker', confirmLabel: 'Report blocker', onCancel: jest.fn() };

describe('ReasonDialog', () => {
  it('requires a reason before confirming', async () => {
    const onConfirm = jest.fn();
    await render(<ReasonDialog {...props} visible onConfirm={onConfirm} />);
    await fireEvent.press(screen.getAllByText('Report blocker').at(-1)!);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.getByText('Please give a reason (at least 3 characters)')).toBeTruthy();

    await fireEvent.changeText(screen.getByLabelText('Reason (recorded in the audit log)'), '  Out of water  ');
    await fireEvent.press(screen.getAllByText('Report blocker').at(-1)!);
    expect(onConfirm).toHaveBeenCalledWith('Out of water');
  });

  it('starts empty every time it opens', async () => {
    const view = await render(<ReasonDialog {...props} visible onConfirm={jest.fn()} />);
    await fireEvent.changeText(screen.getByLabelText('Reason (recorded in the audit log)'), 'Earlier reason');
    await view.rerender(<ReasonDialog {...props} visible={false} onConfirm={jest.fn()} />);
    await view.rerender(<ReasonDialog {...props} visible onConfirm={jest.fn()} />);
    expect(screen.getByLabelText('Reason (recorded in the audit log)').props.value).toBe('');
  });
});
