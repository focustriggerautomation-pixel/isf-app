import { Link } from 'expo-router';
import { useState } from 'react';
import { forgotPasswordInput, PASSWORD_RULE_HINT, resetPasswordInput } from '@isf/shared';
import { AppText, Banner, Button, Screen, TextField } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { useTheme } from '@/theme';
import { useAuth } from '../hooks/useAuth';

export function ForgotPasswordScreen() {
  const { sendPasswordReset, completePasswordReset } = useAuth();
  const { spacing } = useTheme();
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useZodForm(forgotPasswordInput, { email: '' });
  const reset = useZodForm(resetPasswordInput, { code: '', password: '', confirmPassword: '' });

  const submit = async () => {
    const data = form.validate();
    if (!data) return;
    setBusy(true);
    try {
      await sendPasswordReset(data.email);
      setSentTo(data.email);
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // A valid code signs the user in; the auth gate then leaves this screen.
  const complete = async () => {
    const data = reset.validate();
    if (!data || !sentTo) return;
    setBusy(true);
    try {
      await completePasswordReset(sentTo, data.code, data.password);
    } catch (e) {
      reset.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen
      title="Reset password"
      subtitle="Staff invited by the organisers also use this to set their first password."
    >
      {sentTo ? (
        <>
          <Banner
            tone="success"
            title="Check your e-mail"
            message={`If an account exists for ${sentTo}, a 6-digit code is on its way. Enter it below with your new password.`}
          />
          {reset.errors._form ? (
            <Banner tone="danger" title="Could not reset password" message={reset.errors._form} />
          ) : null}
          <TextField
            label="Code from the e-mail"
            value={reset.values.code}
            onChangeText={(t) => reset.setField('code', t)}
            error={reset.errors.code}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            textContentType="oneTimeCode"
            maxLength={6}
            required
          />
          <TextField
            label="New password"
            value={reset.values.password}
            onChangeText={(t) => reset.setField('password', t)}
            error={reset.errors.password}
            secureTextEntry
            autoComplete="new-password"
            hint={PASSWORD_RULE_HINT}
            required
          />
          <TextField
            label="Confirm new password"
            value={reset.values.confirmPassword}
            onChangeText={(t) => reset.setField('confirmPassword', t)}
            error={reset.errors.confirmPassword}
            secureTextEntry
            autoComplete="new-password"
            required
          />
          <Button label="Set new password" onPress={complete} loading={busy} />
          <Button label="Send a new code" variant="ghost" onPress={submit} disabled={busy} />
        </>
      ) : (
        <>
          {form.errors._form ? <Banner tone="danger" title="Could not send code" message={form.errors._form} /> : null}
          <TextField
            label="E-mail"
            value={form.values.email}
            onChangeText={(t) => form.setField('email', t)}
            error={form.errors.email}
            autoCapitalize="none"
            keyboardType="email-address"
            autoComplete="email"
          />
          <Button label="Send reset code" onPress={submit} loading={busy} />
        </>
      )}
      <Link href="/login" accessibilityRole="link" style={{ padding: spacing.sm, alignSelf: 'center' }}>
        <AppText tone="primary" variant="label">
          Back to sign in
        </AppText>
      </Link>
    </Screen>
  );
}
