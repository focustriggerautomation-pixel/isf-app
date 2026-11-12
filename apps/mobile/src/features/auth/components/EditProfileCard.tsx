import { useState } from 'react';
import { View } from 'react-native';
import { isStaff, updateMyProfileInput } from '@isf/shared';
import { AppText, Banner, Button, Card, TextField, Toggle } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { newOperationId } from '@/lib/ids';
import { useTheme } from '@/theme';
import { useSession } from '../hooks/useAuth';
import { profileRepository } from '../repository';

/** Edit the caller's own permitted profile fields (§4 "Own profile R/U"). */
export function EditProfileCard() {
  const session = useSession();
  const { spacing } = useTheme();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const form = useZodForm(updateMyProfileInput, {
    operationId: newOperationId(),
    displayName: session.displayName,
    phone: session.phone ?? '',
    preferences: { shareContactWithVisitors: session.preferences.shareContactWithVisitors },
  });

  const save = async () => {
    setSaved(false);
    const data = form.validate();
    if (!data) return;
    setBusy(true);
    try {
      await profileRepository.update({ ...data, phone: data.phone || null });
      setSaved(true);
      form.setField('operationId', newOperationId());
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Edit profile</AppText>
      {saved ? <Banner tone="success" title="Profile saved" /> : null}
      {form.errors._form ? <Banner tone="danger" title="Could not save" message={form.errors._form} /> : null}
      <TextField
        label="Name"
        value={form.values.displayName ?? ''}
        onChangeText={(t) => form.setField('displayName', t)}
        error={form.errors.displayName}
      />
      <TextField
        label="Phone"
        value={form.values.phone ?? ''}
        onChangeText={(t) => form.setField('phone', t)}
        error={form.errors.phone}
        keyboardType="phone-pad"
        autoComplete="tel"
        hint="Used by event staff to reach you during the event"
      />
      {isStaff(session.role) ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1 }}>
            <AppText variant="label">Share my phone with assigned visitors</AppText>
            <AppText variant="caption" tone="muted">
              Visitors only ever see the volunteer assigned to them.
            </AppText>
          </View>
          <Toggle
            accessibilityLabel="Share my phone with assigned visitors"
            value={form.values.preferences?.shareContactWithVisitors ?? false}
            onValueChange={(v) =>
              form.setField('preferences', { ...form.values.preferences, shareContactWithVisitors: v })
            }
          />
        </View>
      ) : null}
      <Button label="Save profile" onPress={save} loading={busy} variant="secondary" />
    </Card>
  );
}
