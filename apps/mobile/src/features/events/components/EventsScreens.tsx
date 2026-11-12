import { useCallback, useEffect, useState } from 'react';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { createEventInput, updateEventInput, type EventModel, type EventStatus } from '@isf/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  ChipGroup,
  ReasonDialog,
  ResourceView,
  Screen,
  TextField,
} from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useCachedLiveQuery } from '@/lib/offline';
import { useSession } from '@/features/auth';
import { eventsRepository as repo } from '../repository';

const STATUS_TONE = { draft: 'warning', published: 'success', archived: 'neutral' } as const;

/**
 * Events (R-07): one is current for everyone (owner decision, 7 Nov 2026). Super Admin prepares
 * another event by working on it, publishes it and makes it current, with no code change.
 */
export function EventsScreen() {
  const router = useRouter();
  const session = useSession();
  const events = useCachedLiveQuery({ subscribe: repo.subscribeEvents });
  const [working, setWorking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [makeCurrent, setMakeCurrent] = useState<EventModel | null>(null);

  const loadWorking = useCallback(
    () => repo.workingEventId(session.uid).then(setWorking, () => setWorking(null)),
    [session.uid],
  );
  useEffect(() => {
    void loadWorking();
  }, [loadWorking]);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      await loadWorking();
      setMessage({ tone: 'success', text: done });
    } catch (e) {
      setMessage({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  const editingId = (all: EventModel[]) => working ?? all.find((e) => e.isCurrent)?.id ?? null;

  return (
    <Screen title="Events" subtitle="One event is current for everyone" showBack testID="events-screen">
      {message ? <Banner tone={message.tone} title={message.text} /> : null}
      <Button
        label="New event"
        icon="add-outline"
        onPress={() => router.push('/(admin)/event-form' as Href)}
        disabled={busy}
      />
      <ResourceView resource={events} isEmpty={(all) => all.length === 0} loadingLabel="Loading events…">
        {(all) =>
          all.map((e) => (
            <Card key={e.id} testID={`event-${e.id}`}>
              <AppText variant="heading">{e.name}</AppText>
              <AppText tone="muted">
                {e.scheduleFrom === e.startDate
                  ? e.startDate
                  : `${e.scheduleFrom} (${e.preEventLabel ?? 'pre-event'}), `}
                {e.scheduleFrom === e.startDate ? '' : e.startDate} to {e.endDate} · {e.host}
              </AppText>
              <Badge label={e.status} tone={STATUS_TONE[e.status]} />
              {e.isCurrent ? <Badge label="Current" tone="info" /> : null}
              {editingId(all) === e.id ? <Badge label="You are editing this event" tone="accent" /> : null}
              {editingId(all) !== e.id ? (
                <Button
                  label="Work on this event"
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    void act(
                      () => repo.setWorking({ id: e.isCurrent ? null : e.id }),
                      `Content screens now show ${e.name}.`,
                    )
                  }
                />
              ) : null}
              <Button
                label="Edit details"
                variant="ghost"
                disabled={busy}
                onPress={() => router.push(`/(admin)/event-form?id=${e.id}` as Href)}
              />
              {!e.isCurrent && e.status === 'published' ? (
                <Button label="Make current" disabled={busy} onPress={() => setMakeCurrent(e)} />
              ) : null}
            </Card>
          ))
        }
      </ResourceView>
      <ReasonDialog
        visible={!!makeCurrent}
        title={`Make "${makeCurrent?.name ?? ''}" current?`}
        message="Everyone's app, the AI Help Desk and WhatsApp switch to this event."
        confirmLabel="Make current"
        busy={busy}
        onCancel={() => setMakeCurrent(null)}
        onConfirm={(reason) => {
          const e = makeCurrent!;
          setMakeCurrent(null);
          void act(() => repo.setCurrent({ id: e.id, reason }), `${e.name} is now the current event.`);
        }}
      />
    </Screen>
  );
}

type Form = {
  id: string;
  name: string;
  organiser: string;
  host: string;
  scheduleFrom: string;
  startDate: string;
  endDate: string;
  preEventLabel: string;
  edition: string;
  tagline: string;
  websiteUrl: string;
  registrationUrl: string;
  status: EventStatus;
  clone: boolean;
};
const EMPTY: Form = {
  id: '',
  name: '',
  organiser: 'International Startup Foundation (ISF)',
  host: '',
  scheduleFrom: '',
  startDate: '',
  endDate: '',
  preEventLabel: '',
  edition: '',
  tagline: '',
  websiteUrl: '',
  registrationUrl: '',
  status: 'draft',
  clone: true,
};
const orNull = (v: string) => (v.trim() ? v.trim() : null);

/** Create an event (optionally cloning the current one's content as drafts, HDP-15) or edit one. */
export function EventFormScreen() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const events = useCachedLiveQuery({ subscribe: repo.subscribeEvents });
  const existing = id ? events.data?.find((e) => e.id === id) : undefined;
  const current = events.data?.find((e) => e.isCurrent);
  const [form, setForm] = useState<Form | null>(id ? null : EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (id && existing && !form) {
    setForm({
      ...EMPTY,
      ...existing,
      preEventLabel: existing.preEventLabel ?? '',
      edition: existing.edition ?? '',
      tagline: existing.tagline ?? '',
      websiteUrl: existing.websiteUrl ?? '',
      registrationUrl: existing.registrationUrl ?? '',
      clone: false,
    });
  }
  const f = form ?? EMPTY;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm({ ...f, [k]: v });

  const save = async () => {
    const facts = {
      name: f.name,
      organiser: f.organiser,
      host: f.host,
      scheduleFrom: f.scheduleFrom || f.startDate,
      startDate: f.startDate,
      endDate: f.endDate,
      preEventLabel: orNull(f.preEventLabel),
      edition: orNull(f.edition),
      tagline: orNull(f.tagline),
      websiteUrl: orNull(f.websiteUrl),
      registrationUrl: orNull(f.registrationUrl),
    };
    const parsed = id
      ? updateEventInput.safeParse({ id, ...facts, status: f.status })
      : createEventInput.safeParse({ id: f.id, ...facts, cloneFrom: f.clone ? (current?.id ?? null) : null });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(`${String(issue?.path[0] ?? 'Form')}: ${issue?.message ?? 'Check the form'}`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (id) await repo.update(parsed.data as Parameters<typeof repo.update>[0]);
      else await repo.create(parsed.data as Parameters<typeof repo.create>[0]);
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={id ? 'Edit event' : 'New event'} showBack testID="event-form">
      {error ? <Banner tone="danger" title={error} /> : null}
      {!id ? (
        <TextField
          label="Event id"
          hint="Lower-case, for example isf-summit-2027. Cannot be changed later."
          value={f.id}
          onChangeText={(v) => set('id', v)}
          autoCapitalize="none"
        />
      ) : null}
      <TextField label="Name" value={f.name} onChangeText={(v) => set('name', v)} />
      <TextField label="Organiser" value={f.organiser} onChangeText={(v) => set('organiser', v)} />
      <TextField label="Host and place" value={f.host} onChangeText={(v) => set('host', v)} />
      <TextField label="First day (YYYY-MM-DD)" value={f.startDate} onChangeText={(v) => set('startDate', v)} />
      <TextField label="Last day (YYYY-MM-DD)" value={f.endDate} onChangeText={(v) => set('endDate', v)} />
      <TextField
        label="Schedule starts (YYYY-MM-DD, optional)"
        hint="Only if sessions start before the first day, for example a welcome dinner."
        value={f.scheduleFrom}
        onChangeText={(v) => set('scheduleFrom', v)}
      />
      <TextField
        label="Name for days before the first day"
        hint="For example Welcome dinner."
        value={f.preEventLabel}
        onChangeText={(v) => set('preEventLabel', v)}
      />
      <TextField label="Edition name (optional)" value={f.edition} onChangeText={(v) => set('edition', v)} />
      <TextField label="Motto (optional)" value={f.tagline} onChangeText={(v) => set('tagline', v)} />
      <TextField label="Website (https://…)" value={f.websiteUrl} onChangeText={(v) => set('websiteUrl', v)} />
      <TextField
        label="Registration link (https://…)"
        value={f.registrationUrl}
        onChangeText={(v) => set('registrationUrl', v)}
      />
      {id ? (
        <ChipGroup
          accessibilityLabel="Status"
          options={[
            { value: 'draft', label: 'Draft' },
            { value: 'published', label: 'Published' },
            { value: 'archived', label: 'Archived' },
          ]}
          selected={[f.status]}
          onToggle={(v) => set('status', v as EventStatus)}
        />
      ) : current ? (
        <ChipGroup
          accessibilityLabel="Start from"
          options={[
            { value: 'clone', label: `Copy content of ${current.name} as drafts` },
            { value: 'empty', label: 'Start empty' },
          ]}
          selected={[f.clone ? 'clone' : 'empty']}
          onToggle={(v) => set('clone', v === 'clone')}
        />
      ) : null}
      <Button label={id ? 'Save event' : 'Create event'} onPress={() => void save()} loading={busy} />
    </Screen>
  );
}
