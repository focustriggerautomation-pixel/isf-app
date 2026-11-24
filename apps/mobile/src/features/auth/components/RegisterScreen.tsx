import { Link } from 'expo-router';
import { useState } from 'react';
import { confirmEmailInput, PASSWORD_RULE_HINT, registerAccountInput } from '@isf/shared';
import { AppText, Banner, Button, Screen, TextField } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { useTheme } from '@/theme';
import { useAuth } from '../hooks/useAuth';

export function RegisterScreen() {
  const { register, confirmEmail, resendConfirmation } = useAuth();
  const { spacing } = useTheme();
  const [busy, setBusy] = useState(false);
  /** Set when the project requires e-mail confirmation before the first sign-in. */
  const [confirming, setConfirming] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const form = useZodForm(registerAccountInput, { displayName: '', email: '', password: '', confirmPassword: '' });
  const confirm = useZodForm(confirmEmailInput, { code: '' });

  const submit = async () => {
    const data = form.validate();
    if (!data) return;
    setBusy(true);
    try {
      const { confirmationRequired } = await register({
        displayName: data.displayName,
        email: data.email,
        password: data.password,
      });
      if (confirmationRequired) setConfirming(data.email);
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  // A valid code signs the new account in; the auth gate then leaves this screen.
  const verify = async () => {
    const data = confirm.validate();
    if (!data || !confirming) return;
    setBusy(true);
    try {
      await confirmEmail(confirming, data.code);
    } catch (e) {
      confirm.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!confirming) return;
    try {
      await resendConfirmation(confirming);
      setResent(true);
    } catch (e) {
      confirm.setFormError(toUserMessage(e));
    }
  };

  if (confirming) {
    return (
      <Screen title="Confirm your e-mail" subtitle={`We sent a 6-digit code to ${confirming}.`}>
        {resent ? <Banner tone="success" title="Code sent" message="Check your inbox (and spam folder)." /> : null}
        {confirm.errors._form ? (
          <Banner tone="danger" title="Could not confirm" message={confirm.errors._form} />
        ) : null}
        <TextField
          label="Code from the e-mail"
          value={confirm.values.code}
          onChangeText={(t) => confirm.setField('code', t)}
          error={confirm.errors.code}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
          required
        />
        <Button label="Confirm and continue" onPress={verify} loading={busy} />
        <Button label="Send a new code" variant="ghost" onPress={resend} disabled={busy} />
      </Screen>
    );
  }

  return (
    <Screen
      title="Create visitor account"
      subtitle="Step 1 of 2 — your login. You'll complete your event registration next."
    >
      {form.errors._form ? <Banner tone="danger" title="Could not create account" message={form.errors._form} /> : null}
      <TextField
        label="Full name"
        value={form.values.displayName}
        onChangeText={(t) => form.setField('displayName', t)}
        error={form.errors.displayName}
        autoComplete="name"
        textContentType="name"
        required
      />
      <TextField
        label="E-mail"
        value={form.values.email}
        onChangeText={(t) => form.setField('email', t)}
        error={form.errors.email}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
        required
      />
      <TextField
        label="Password"
        value={form.values.password}
        onChangeText={(t) => form.setField('password', t)}
        error={form.errors.password}
        secureTextEntry
        autoComplete="new-password"
        hint={PASSWORD_RULE_HINT}
        required
      />
      <TextField
        label="Confirm password"
        value={form.values.confirmPassword}
        onChangeText={(t) => form.setField('confirmPassword', t)}
        error={form.errors.confirmPassword}
        secureTextEntry
        autoComplete="new-password"
        required
      />
      <Button label="Create account" onPress={submit} loading={busy} />
      <AppText tone="muted" variant="caption" style={{ textAlign: 'center', marginVertical: spacing.xs }}>
        By creating an account, you agree to our{' '}
        <Link href="/privacy" accessibilityRole="link">
          <AppText tone="primary" variant="caption" style={{ textDecorationLine: 'underline' }}>
            Privacy Policy
          </AppText>
        </Link>
        .
      </AppText>
      <AppText tone="muted" variant="caption">
        Creating an account does not register you for the event or approve attendance. Event staff review every
        registration.
      </AppText>
      <Link href="/login" accessibilityRole="link" style={{ padding: spacing.sm, alignSelf: 'center' }}>
        <AppText tone="primary" variant="label">
          Already have an account? Sign in
        </AppText>
      </Link>
    </Screen>
  );
}
