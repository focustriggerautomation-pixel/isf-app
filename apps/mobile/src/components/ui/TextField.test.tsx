import { fireEvent, render, screen } from '@testing-library/react-native';
import { TextField } from './TextField';

describe('TextField password visibility', () => {
  it('hides a password by default and shows it after the eye button is pressed', async () => {
    await render(<TextField label="Password" value="hunter22" onChangeText={() => {}} secureTextEntry testID="pw" />);
    expect(screen.getByTestId('pw').props.secureTextEntry).toBe(true);

    await fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
    expect(screen.getByTestId('pw').props.secureTextEntry).toBe(false);

    await fireEvent.press(screen.getByRole('button', { name: 'Hide password' }));
    expect(screen.getByTestId('pw').props.secureTextEntry).toBe(true);
  });

  it('gives an ordinary field no eye button', async () => {
    await render(<TextField label="E-mail" value="" onChangeText={() => {}} testID="email" />);
    expect(screen.queryByRole('button', { name: 'Show password' })).toBeNull();
    expect(screen.getByTestId('email').props.secureTextEntry).toBeFalsy();
  });
});
