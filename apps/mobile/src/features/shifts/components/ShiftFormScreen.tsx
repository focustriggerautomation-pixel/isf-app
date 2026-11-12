import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { TEAMS } from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, LoadingState, Screen, TextField } from '@/components/ui';
import { useTeamMembers } from '@/features/teams';
import { toUserMessage } from '@/lib/errors';
import { parseIstInput, toIstInput } from '@/lib/time';
import { useTeamShifts } from '../hooks/useShifts';
import type { ShiftModel } from '../models';
import { shiftsRepository } from '../repository';

export function ShiftFormScreen() {
  const { teamId, id } = useLocalSearchParams<{ teamId: string; id?: string }>();
  const shifts = useTeamShifts(teamId ?? null);
  if (id && shifts.data === undefined) return <LoadingState />;
  const existing = id ? (shifts.data?.find((s) => s.id === id) ?? null) : null;
  return <ShiftForm key={id ?? 'new'} teamId={teamId ?? ''} existing={existing} />;
}

function ShiftForm({ teamId, existing }: { teamId: string; existing: ShiftModel | null }) {
  const router = useRouter();
  const members = useTeamMembers(teamId);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [location, setLocation] = useState(existing?.locationText ?? '');
  const [start, setStart] = useState(existing ? toIstInput(existing.startAt) : '');
  const [end, setEnd] = useState(existing ? toIstInput(existing.endAt) : '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [assignees, setAssignees] = useState<string[]>(existing?.assigneeIds ?? []);
  const [cancelled, setCancelled] = useState(existing?.status === 'cancelled');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const startAt = parseIstInput(start);
    const endAt = parseIstInput(end);
    if (title.trim().length < 3 || !startAt || !endAt) {
      setError('Enter a title and start/end as YYYY-MM-DD HH:MM (IST).');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await shiftsRepository.upsert({
        shiftId: existing?.id,
        teamId: teamId as (typeof TEAMS)[number]['id'],
        title: title.trim(),
        locationText: location.trim() || null,
        startAt,
        endAt,
        assigneeIds: assignees,
        notes: notes.trim() || null,
        status: cancelled ? 'cancelled' : 'scheduled',
      });
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={existing ? 'Edit shift' : 'New shift'} subtitle={TEAMS.find((t) => t.id === teamId)?.name} showBack>
      {error ? <Banner tone="danger" title="Could not save" message={error} /> : null}
      <TextField label="Title" value={title} onChangeText={setTitle} required />
      <TextField label="Location" value={location} onChangeText={setLocation} />
      <TextField label="Starts (IST)" value={start} onChangeText={setStart} placeholder="2026-12-18 08:00" />
      <TextField label="Ends (IST)" value={end} onChangeText={setEnd} placeholder="2026-12-18 12:00" />
      <TextField label="Notes" value={notes} onChangeText={setNotes} multiline />
      <AppText variant="label">Team members on this shift</AppText>
      <ChipGroup
        options={(members.data ?? []).map((m) => ({ value: m.uid, label: m.displayName }))}
        selected={assignees}
        onToggle={(uid) => setAssignees((a) => (a.includes(uid) ? a.filter((x) => x !== uid) : [...a, uid]))}
        accessibilityLabel="Shift members"
      />
      {existing ? (
        <ChipGroup
          options={[
            { value: 'scheduled', label: 'Scheduled' },
            { value: 'cancelled', label: 'Cancelled' },
          ]}
          selected={[cancelled ? 'cancelled' : 'scheduled']}
          onToggle={(v) => setCancelled(v === 'cancelled')}
          accessibilityLabel="Shift status"
        />
      ) : null}
      <Button label="Save shift" onPress={save} loading={busy} />
    </Screen>
  );
}
