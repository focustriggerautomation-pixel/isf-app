import { useState } from 'react';
import {
  ASSISTANCE_CATEGORIES,
  ASSISTANCE_PRIORITIES,
  type AssistanceCategory,
  type AssistanceKind,
  type AssistancePriority,
} from '@isf/shared';
import { AppText, Banner, Button, Card, ChipGroup, TextField } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useCreateAssistanceRequest } from '../hooks/useAssistance';

const pretty = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

/** Raise a help request (visitors) or report an incident/staffing need (staff). Works offline. */
export function RequestHelpCard({
  kinds = ['assistance'],
  initialKind,
}: {
  kinds?: AssistanceKind[];
  /** Preselect one of `kinds` (the lead home's "Request staff" and "Report an incident"). */
  initialKind?: AssistanceKind;
}) {
  const create = useCreateAssistanceRequest();
  const [kind, setKind] = useState<AssistanceKind>(initialKind ?? kinds[0] ?? 'assistance');
  const [category, setCategory] = useState<AssistanceCategory>('general');
  const [priority, setPriority] = useState<AssistancePriority>('normal');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    tone: 'success' | 'warning' | 'danger';
    title: string;
    message?: string;
  } | null>(null);

  const submit = async () => {
    if (description.trim().length < 5) {
      setResult({ tone: 'danger', title: 'Describe what you need (at least 5 characters)' });
      return;
    }
    setBusy(true);
    try {
      const res = await create({ kind, category, priority, description: description.trim() });
      setDescription('');
      setResult(
        res.status === 'done'
          ? { tone: 'success', title: 'Request sent', message: 'You will be notified when someone responds.' }
          : {
              tone: 'warning',
              title: 'Saved — waiting to send',
              message: 'You are offline. It will be sent automatically when you reconnect.',
            },
      );
    } catch (e) {
      setResult({ tone: 'danger', title: 'Could not send', message: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">{kinds.length > 1 ? 'Report or request' : 'Ask for help'}</AppText>
      {kinds.length > 1 ? <AppText variant="label">What is it?</AppText> : null}
      {kinds.length > 1 ? (
        <ChipGroup
          options={kinds.map((k) => ({ value: k, label: k === 'staffing' ? 'Staffing change' : pretty(k) }))}
          selected={[kind]}
          onToggle={setKind}
          accessibilityLabel="Request type"
        />
      ) : null}
      {kind !== 'staffing' ? <AppText variant="label">What is it about?</AppText> : null}
      {kind !== 'staffing' ? (
        <ChipGroup
          options={ASSISTANCE_CATEGORIES.filter((c) => c !== 'staffing').map((c) => ({ value: c, label: pretty(c) }))}
          selected={[category]}
          onToggle={setCategory}
          accessibilityLabel="Category"
        />
      ) : null}
      <TextField label="What do you need?" value={description} onChangeText={setDescription} multiline />
      <AppText variant="label">How urgent is it?</AppText>
      <ChipGroup
        options={ASSISTANCE_PRIORITIES.map((p) => ({ value: p, label: pretty(p) }))}
        selected={[priority]}
        onToggle={setPriority}
        accessibilityLabel="Priority"
      />
      {result ? <Banner tone={result.tone} title={result.title} message={result.message} /> : null}
      <Button label="Send" icon="send-outline" onPress={submit} loading={busy} />
    </Card>
  );
}
