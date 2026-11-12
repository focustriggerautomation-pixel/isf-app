import { useRouter } from 'expo-router';
import { useState } from 'react';
import { linkRegistrationInput } from '@isf/shared';
import { AppText, Banner, Button, Screen, TextField } from '@/components/ui';
import { useAuth, useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { registrationsRepository } from '../repository';

/** Link a website registration using its reference code and a verified matching e-mail (§7.3). */
export function LinkRegistrationScreen() {
  const session = useSession();
  const { refreshSession } = useAuth();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const form = useZodForm(linkRegistrationInput, { referenceCode: '' });

  const submit = async () => {
    const data = form.validate();
    if (!data) return;
    setBusy(true);
    try {
      await refreshSession(); // pick up a just-completed e-mail verification
      await registrationsRepository.link(data);
      router.back();
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Link website registration" showBack>
      <AppText>
        Enter the reference code from your registration confirmation. It must belong to the same e-mail as this account
        ({session.email}).
      </AppText>
      {!session.emailVerified ? (
        <Banner
          tone="warning"
          title="Verify your e-mail first"
          message="Confirm your e-mail with the code we sent, then come back here."
        />
      ) : null}
      {form.errors._form ? <Banner tone="danger" title="Could not link" message={form.errors._form} /> : null}
      <TextField
        label="Reference code"
        value={form.values.referenceCode}
        onChangeText={(t) => form.setField('referenceCode', t)}
        error={form.errors.referenceCode}
        autoCapitalize="characters"
        placeholder="ISF26-AB12CD34"
      />
      <Button label="Link registration" icon="link-outline" onPress={submit} loading={busy} />
    </Screen>
  );
}
