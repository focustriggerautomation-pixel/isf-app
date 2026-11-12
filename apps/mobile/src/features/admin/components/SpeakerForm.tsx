import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { speakerInput } from '@isf/shared';
import { AppText, Button, FormScreen, LoadingState, ReasonDialog, TextField, Toggle } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { fieldErrors, type FieldMessages } from '@/lib/forms';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import { useAdminSpeakers } from '../hooks/useContent';
import type { AdminSpeakerModel } from '../models';

interface SpeakerValues {
  name: string;
  title: string;
  organisation: string;
  bio: string;
  userId: string;
  published: boolean;
}

/** Create or edit a programme speaker. Speakers appear on Schedule once published and linked to a session. */
export function SpeakerFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const speakers = useAdminSpeakers();
  if (id && speakers.data === undefined) return <LoadingState />;
  const existing = id ? (speakers.data?.find((s) => s.id === id) ?? null) : null;
  return <SpeakerForm key={id ?? 'new'} id={id ?? null} existing={existing} />;
}

function SpeakerForm({ id, existing }: { id: string | null; existing: AdminSpeakerModel | null }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const [v, setV] = useState<SpeakerValues>({
    name: existing?.name ?? '',
    title: existing?.title ?? '',
    organisation: existing?.organisation ?? '',
    bio: existing?.bio ?? '',
    userId: existing?.userId ?? '',
    published: existing?.publicationStatus === 'published',
  });
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const set = <K extends keyof SpeakerValues>(k: K, value: SpeakerValues[K]) => setV((s) => ({ ...s, [k]: value }));

  const save = async () => {
    const parsed = speakerInput.safeParse({
      id: id ?? repo.newId('sessionDrafts'),
      name: v.name,
      title: v.title.trim() || null,
      organisation: v.organisation.trim() || null,
      bio: v.bio,
      userId: v.userId.trim() || null,
      published: v.published,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setBusy(true);
    try {
      await repo.saveSpeaker(parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async (reason: string) => {
    if (!id) return;
    setBusy(true);
    try {
      await repo.withdrawSpeaker(id, reason);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
      setWithdrawing(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit speaker' : 'New speaker'} error={errors._form}>
      <TextField label="Name" value={v.name} onChangeText={(t) => set('name', t)} error={errors.name} required />
      <TextField label="Title (optional)" value={v.title} onChangeText={(t) => set('title', t)} error={errors.title} />
      <TextField
        label="Organisation (optional)"
        value={v.organisation}
        onChangeText={(t) => set('organisation', t)}
        error={errors.organisation}
      />
      <TextField
        label="About (optional)"
        value={v.bio}
        onChangeText={(t) => set('bio', t)}
        error={errors.bio}
        multiline
      />
      <TextField
        label="App account ID (optional)"
        value={v.userId}
        onChangeText={(t) => set('userId', t)}
        error={errors.userId}
        hint="Links the speaker's own account, so Schedule shows them their sessions."
        autoCapitalize="none"
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>Published</AppText>
        <Toggle accessibilityLabel="Published" value={v.published} onValueChange={(x) => set('published', x)} />
      </View>
      <AppText variant="caption" tone="muted">
        Only publish confirmed speakers. No phone number or e-mail is kept for speakers.
      </AppText>
      <Button label="Save speaker" onPress={save} loading={busy} />
      {existing && existing.publicationStatus !== 'withdrawn' ? (
        <Button label="Withdraw speaker" variant="ghost" onPress={() => setWithdrawing(true)} />
      ) : null}
      <ReasonDialog
        visible={withdrawing}
        title={`Withdraw ${existing?.name ?? 'this speaker'}?`}
        message="They disappear from the schedule. The record is kept."
        confirmLabel="Withdraw"
        destructive
        busy={busy}
        onCancel={() => setWithdrawing(false)}
        onConfirm={withdraw}
      />
    </FormScreen>
  );
}
