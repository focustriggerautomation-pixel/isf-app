import {
  computeJuryResults,
  JURY_WEIGHT_TOTAL,
  juryTotal,
  juryWeightTotal,
  REGISTRATION_CATEGORY_LABELS,
  upsertJuryCriterionInput,
  upsertJuryEntryInput,
  upsertJuryRoundInput,
  type RegistrationCategory,
} from '@isf/shared';
import { Ionicons } from '@expo/vector-icons';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  Appear,
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  EmptyState,
  FormScreen,
  KeyValue,
  ListRow,
  LoadingState,
  PressableScale,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  TextField,
  confirmAction,
  notify,
} from '@/components/ui';
import { saveCsv } from '@/features/admin/exportFile';
import { toUserMessage } from '@/lib/errors';
import { fieldErrors, type FieldMessages } from '@/lib/forms';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { useImportCandidates, useJurors, useJuryRound, useJuryRounds } from '../hooks/useJury';
import type { JuryRoundBundle } from '../models';
import { juryRepository as repo } from '../repository';
import { EntryStateBadge, formatTotal, ProgressBar, RoundStatusBadge } from './JuryParts';

const roundHref = (roundId: string) => `/(admin)/jury/${roundId}` as Href;

// ------------------------------------------------------------------ rounds

/** All evaluation rounds, newest first. */
export function JuryAdminRoundsScreen() {
  const router = useRouter();
  const rounds = useJuryRounds();
  return (
    <Screen
      title="Jury evaluation"
      subtitle="Rounds, scoring criteria, startups and results"
      showBack
      refreshing={rounds.status === 'loading'}
      onRefresh={rounds.refresh}
      testID="jury-admin-rounds"
    >
      <Button label="New round" icon="add" onPress={() => router.push('/(admin)/jury-round-form' as Href)} />
      <ResourceView
        resource={rounds}
        isEmpty={(r) => r.length === 0}
        empty={{
          icon: 'ribbon-outline',
          title: 'No rounds yet',
          message: 'Create a round (for example "Pitch round 1"), add criteria and startups, then pick the jury.',
        }}
      >
        {(list) =>
          list.map((r) => (
            <ListRow
              key={r.id}
              title={r.name}
              subtitle={`${r.jurorIds.length} jury member${r.jurorIds.length === 1 ? '' : 's'}`}
              icon="ribbon-outline"
              swatch="gold"
              right={<RoundStatusBadge status={r.status} />}
              onPress={() => router.push(roundHref(r.id))}
            />
          ))
        }
      </ResourceView>
    </Screen>
  );
}

export function JuryRoundFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const round = useJuryRound(id ?? null);
  if (id && round.data === undefined) return <LoadingState />;
  return <RoundForm key={id ?? 'new'} id={id ?? null} bundle={round.data ?? null} />;
}

function RoundForm({ id, bundle }: { id: string | null; bundle: JuryRoundBundle | null }) {
  const router = useRouter();
  const [v, setV] = useState({ name: bundle?.round.name ?? '', description: bundle?.round.description ?? '' });
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const parsed = upsertJuryRoundInput.safeParse({ ...v, roundId: id ?? undefined });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      const { roundId } = await repo.upsertRound(parsed.data);
      if (id) router.back();
      else router.replace(roundHref(roundId));
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormScreen title={id ? 'Edit round' : 'New round'} error={errors._form}>
      <TextField
        label="Round name"
        value={v.name}
        onChangeText={(t) => setV({ ...v, name: t })}
        error={errors.name}
        placeholder="e.g. Pitch round 1, Finals"
        required
      />
      <TextField
        label="Note for the jury (optional)"
        value={v.description}
        onChangeText={(t) => setV({ ...v, description: t })}
        error={errors.description}
        multiline
        numberOfLines={3}
        hint="Shown to jury members above the startup list."
      />
      <Button label={id ? 'Save' : 'Create round'} onPress={save} loading={busy} />
    </FormScreen>
  );
}

// ------------------------------------------------------------- one round

/** Set up a round, open and close scoring, follow progress and see the leaderboard. */
export function JuryAdminRoundScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const round = useJuryRound(id ?? null);
  return (
    <Screen title="Evaluation round" showBack refreshing={round.status === 'loading'} onRefresh={round.refresh}>
      <ResourceView resource={round} isEmpty={(b) => !b} empty={{ title: 'Round not found' }}>
        {(bundle) => <RoundManager bundle={bundle!} />}
      </ResourceView>
    </Screen>
  );
}

function CheckItem({ ok, label }: { ok: boolean; label: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View
      style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}
      accessible
      accessibilityLabel={`${label}: ${ok ? 'done' : 'to do'}`}
    >
      <Ionicons
        name={ok ? 'checkmark-circle' : 'ellipse-outline'}
        size={20}
        color={ok ? colors.success : colors.textMuted}
        importantForAccessibility="no"
      />
      <AppText style={{ flex: 1 }}>{label}</AppText>
    </View>
  );
}

function RoundManager({ bundle }: { bundle: JuryRoundBundle }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const jurors = useJurors();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { round, criteria, entries, scores } = bundle;
  const names = useMemo(() => new Map((jurors.data ?? []).map((j) => [j.uid, j.displayName])), [jurors.data]);
  const results = useMemo(
    () => computeJuryResults({ criteria, entries, scores, jurorIds: round.jurorIds }),
    [criteria, entries, scores, round.jurorIds],
  );
  const weights = juryWeightTotal(criteria);
  const ready = {
    criteria: criteria.length > 0 && weights === JURY_WEIGHT_TOTAL,
    entries: entries.length > 0,
    panel: round.jurorIds.length > 0,
  };
  const draft = round.status === 'draft';
  const closed = round.status === 'closed';

  const setStatus = async (status: 'draft' | 'open' | 'closed') => {
    const copy = {
      open: [
        'Open scoring?',
        'Jury members can start scoring. Criteria cannot change while anyone has scored.',
        'Open scoring',
      ],
      closed: ['Close scoring?', 'Jury members can no longer change marks. You can reopen it later.', 'Close scoring'],
      draft: ['Back to set-up?', 'Jury members will not see the round until you open it again.', 'Back to set-up'],
    }[status];
    if (!(await confirmAction(copy[0]!, copy[1]!, copy[2]!, status === 'closed'))) return;
    setBusy(status);
    setError(null);
    try {
      await repo.setRoundStatus({ roundId: round.id, status });
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const exportCsv = async () => {
    setBusy('export');
    setError(null);
    try {
      const file = await repo.exportResults(round.id);
      await saveCsv(file.fileName, file.csv);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const go = (path: string) => router.push(path as Href);

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppText variant="title" style={{ flex: 1 }}>
            {round.name}
          </AppText>
          <RoundStatusBadge status={round.status} />
        </View>
        {round.description ? <AppText tone="muted">{round.description}</AppText> : null}
        {round.openedAt ? <KeyValue label="Opened" value={formatDateTime(round.openedAt)} /> : null}
        {round.closedAt ? <KeyValue label="Closed" value={formatDateTime(round.closedAt)} /> : null}
        <Button
          label="Edit name or note"
          variant="ghost"
          icon="create-outline"
          fullWidth={false}
          onPress={() => go(`/(admin)/jury-round-form?id=${round.id}`)}
        />
      </Card>

      {error ? <Banner tone="danger" title="Could not complete that" message={error} /> : null}

      {draft ? (
        <Card>
          <AppText variant="heading">Before you open scoring</AppText>
          <CheckItem ok={ready.criteria} label={`Criteria weights add up to 100% (now ${weights}%)`} />
          <CheckItem ok={ready.entries} label={`At least one startup (${entries.length})`} />
          <CheckItem ok={ready.panel} label={`At least one jury member (${round.jurorIds.length})`} />
          <Button
            label="Open scoring"
            icon="play-circle-outline"
            onPress={() => setStatus('open')}
            loading={busy === 'open'}
            disabled={!ready.criteria || !ready.entries || !ready.panel || !!busy}
            testID="jury-open-round"
          />
          {!ready.criteria || !ready.entries || !ready.panel ? (
            <AppText tone="muted" variant="caption" testID="jury-open-hint">
              {[
                !ready.criteria
                  ? criteria.length === 0
                    ? 'add a scoring criterion under Scoring criteria'
                    : `make the criteria weights add up to 100% (now ${weights}%)`
                  : null,
                !ready.entries ? 'add at least one startup under Startups' : null,
                !ready.panel ? 'choose at least one jury member under Jury panel' : null,
              ]
                .filter(Boolean)
                .join(', ')
                .replace(/^./, (c) => `To open scoring, ${c}`)}
              .
            </AppText>
          ) : null}
        </Card>
      ) : (
        <Card>
          <AppText variant="heading">Progress</AppText>
          <ProgressBar
            value={results.completion}
            label={`${Math.round(results.completion * 100)}% of evaluations done`}
          />
          <AppText variant="label">{Math.round(results.completion * 100)}% of evaluations done</AppText>
          {results.jurors.map((j) => (
            <KeyValue
              key={j.jurorId}
              label={names.get(j.jurorId) ?? 'Jury member'}
              value={`${j.submitted + j.conflicts} of ${entries.length} done${j.drafts ? ` · ${j.drafts} draft` : ''}${j.conflicts ? ` · ${j.conflicts} conflict` : ''}`}
            />
          ))}
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            {closed ? (
              <Button
                label="Reopen scoring"
                icon="play-circle-outline"
                onPress={() => setStatus('open')}
                loading={busy === 'open'}
                disabled={!!busy}
                fullWidth={false}
              />
            ) : (
              <Button
                label="Close scoring"
                variant="danger"
                icon="lock-closed-outline"
                onPress={() => setStatus('closed')}
                loading={busy === 'closed'}
                disabled={!!busy}
                fullWidth={false}
              />
            )}
            {!closed && scores.length === 0 ? (
              <Button
                label="Back to set-up"
                variant="ghost"
                onPress={() => setStatus('draft')}
                loading={busy === 'draft'}
                disabled={!!busy}
                fullWidth={false}
              />
            ) : null}
          </View>
        </Card>
      )}

      {!draft ? (
        <>
          <SectionHeader
            title="Leaderboard"
            subtitle="Average of submitted totals, out of 100"
            right={
              <Button
                label="Export CSV"
                variant="ghost"
                icon="download-outline"
                onPress={exportCsv}
                loading={busy === 'export'}
                fullWidth={false}
              />
            }
          />
          {results.entries.map((r, i) => (
            <Appear key={r.entryId} index={i}>
              <ListRow
                title={`${r.rank ? `#${r.rank}  ` : ''}${r.name}`}
                subtitle={`${r.submitted} submitted · ${r.pending} pending${r.conflicts ? ` · ${r.conflicts} conflict` : ''}`}
                meta={
                  r.spread && r.spread.min !== r.spread.max
                    ? `Range ${formatTotal(r.spread.min)}–${formatTotal(r.spread.max)}`
                    : null
                }
                right={<AppText variant="heading">{formatTotal(r.average)}</AppText>}
                onPress={() => go(`/(admin)/jury-entry?roundId=${round.id}&entryId=${r.entryId}`)}
              />
            </Appear>
          ))}
        </>
      ) : null}

      <SectionHeader
        title="Scoring criteria"
        subtitle={`Weights total ${weights}% of 100%`}
        right={
          draft ? (
            <Button
              label="Add"
              variant="ghost"
              icon="add"
              fullWidth={false}
              onPress={() => go(`/(admin)/jury-criterion?roundId=${round.id}&order=${criteria.length}`)}
            />
          ) : null
        }
      />
      {!draft ? (
        <AppText variant="caption" tone="muted">
          Criteria are fixed while the round is open or closed.
        </AppText>
      ) : null}
      {criteria.length === 0 ? (
        <EmptyState
          icon="list-outline"
          title="No criteria yet"
          message="For example Innovation 30%, Market 25%, Team 25%, Traction 20%."
        />
      ) : (
        criteria.map((c) => (
          <ListRow
            key={c.id}
            title={c.name}
            subtitle={c.description || null}
            meta={`Marked out of ${c.maxScore}`}
            right={<Badge label={`${c.weight}%`} tone="brand" />}
            onPress={draft ? () => go(`/(admin)/jury-criterion?roundId=${round.id}&criterionId=${c.id}`) : undefined}
          />
        ))
      )}

      <SectionHeader
        title={`Startups (${entries.length})`}
        right={
          !closed ? (
            <Button
              label="Add"
              variant="ghost"
              icon="add"
              fullWidth={false}
              onPress={() => go(`/(admin)/jury-entry-form?roundId=${round.id}`)}
            />
          ) : null
        }
      />
      {!closed ? (
        <Button
          label="Add from approved registrations"
          variant="secondary"
          icon="people-outline"
          onPress={() => go(`/(admin)/jury-import?roundId=${round.id}`)}
        />
      ) : null}
      {entries.map((e) => (
        <ListRow
          key={e.id}
          title={`${e.pitchOrder ? `${e.pitchOrder}. ` : ''}${e.name}`}
          subtitle={[e.sector, e.teamNames].filter(Boolean).join(' · ') || null}
          onPress={() => go(`/(admin)/jury-entry?roundId=${round.id}&entryId=${e.id}`)}
        />
      ))}

      <SectionHeader
        title={`Jury panel (${round.jurorIds.length})`}
        right={
          !closed ? (
            <Button
              label="Edit"
              variant="ghost"
              icon="create-outline"
              fullWidth={false}
              onPress={() => go(`/(admin)/jury-panel?roundId=${round.id}`)}
            />
          ) : null
        }
      />
      {round.jurorIds.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No jury members yet"
          message="Give people the Jury Member role under People, then add them here."
        />
      ) : (
        round.jurorIds.map((uid) => <ListRow key={uid} title={names.get(uid) ?? 'Jury member'} icon="person-outline" />)
      )}
    </View>
  );
}

// -------------------------------------------------------------- criteria

export function JuryCriterionFormScreen() {
  const { roundId, criterionId, order } = useLocalSearchParams<{
    roundId: string;
    criterionId?: string;
    order?: string;
  }>();
  const round = useJuryRound(roundId ?? null);
  if (round.data === undefined) return <LoadingState />;
  const existing = round.data?.criteria.find((c) => c.id === criterionId) ?? null;
  const others = (round.data?.criteria ?? []).filter((c) => c.id !== criterionId);
  return (
    <CriterionForm
      key={criterionId ?? 'new'}
      roundId={roundId!}
      existing={existing}
      remaining={JURY_WEIGHT_TOTAL - juryWeightTotal(others)}
      order={Number(order ?? others.length)}
    />
  );
}

function CriterionForm({
  roundId,
  existing,
  remaining,
  order,
}: {
  roundId: string;
  existing: {
    id: string;
    name: string;
    description: string;
    maxScore: number;
    weight: number;
    sortOrder: number;
  } | null;
  remaining: number;
  order: number;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    name: existing?.name ?? '',
    description: existing?.description ?? '',
    maxScore: String(existing?.maxScore ?? 10),
    weight: String(existing?.weight ?? Math.max(remaining, 1)),
  });
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const parsed = upsertJuryCriterionInput.safeParse({
      roundId,
      criterionId: existing?.id,
      name: v.name,
      description: v.description,
      maxScore: Number(v.maxScore),
      weight: Number(v.weight),
      sortOrder: existing?.sortOrder ?? order,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.upsertCriterion(parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!existing || !(await confirmAction('Remove this criterion?', existing.name, 'Remove', true))) return;
    setBusy(true);
    try {
      await repo.deleteCriterion(existing.id);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormScreen title={existing ? 'Edit criterion' : 'New criterion'} error={errors._form}>
      <TextField
        label="Criterion"
        value={v.name}
        onChangeText={(t) => setV({ ...v, name: t })}
        error={errors.name}
        placeholder="e.g. Innovation"
        required
      />
      <TextField
        label="What jurors should look for (optional)"
        value={v.description}
        onChangeText={(t) => setV({ ...v, description: t })}
        error={errors.description}
        multiline
        numberOfLines={3}
      />
      <TextField
        label="Weight (%)"
        value={v.weight}
        onChangeText={(t) => setV({ ...v, weight: t.replace(/[^0-9]/g, '') })}
        error={errors.weight}
        keyboardType="number-pad"
        hint={`${remaining}% of the 100% is still free for this criterion.`}
        required
      />
      <TextField
        label="Marked out of"
        value={v.maxScore}
        onChangeText={(t) => setV({ ...v, maxScore: t.replace(/[^0-9]/g, '') })}
        error={errors.maxScore}
        keyboardType="number-pad"
        hint="10 is easiest on a phone: jurors tap a mark from 0 to 10."
        required
      />
      <Button label="Save" onPress={save} loading={busy} />
      {existing ? <Button label="Remove criterion" variant="danger" onPress={remove} disabled={busy} /> : null}
    </FormScreen>
  );
}

// -------------------------------------------------------------- startups

export function JuryEntryFormScreen() {
  const { roundId, entryId } = useLocalSearchParams<{ roundId: string; entryId?: string }>();
  const round = useJuryRound(roundId ?? null);
  if (round.data === undefined) return <LoadingState />;
  const existing = round.data?.entries.find((e) => e.id === entryId) ?? null;
  return <EntryForm key={entryId ?? 'new'} roundId={roundId!} existing={existing} />;
}

function EntryForm({
  roundId,
  existing,
}: {
  roundId: string;
  existing: {
    id: string;
    name: string;
    teamNames: string;
    sector: string;
    summary: string;
    pitchOrder: number | null;
  } | null;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    name: existing?.name ?? '',
    teamNames: existing?.teamNames ?? '',
    sector: existing?.sector ?? '',
    summary: existing?.summary ?? '',
    pitchOrder: existing?.pitchOrder ? String(existing.pitchOrder) : '',
  });
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const parsed = upsertJuryEntryInput.safeParse({
      roundId,
      entryId: existing?.id,
      ...v,
      pitchOrder: v.pitchOrder ? Number(v.pitchOrder) : null,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.upsertEntry(parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormScreen title={existing ? 'Edit startup' : 'Add startup'} error={errors._form}>
      <TextField
        label="Startup name"
        value={v.name}
        onChangeText={(t) => setV({ ...v, name: t })}
        error={errors.name}
        required
      />
      <TextField
        label="Founders / team"
        value={v.teamNames}
        onChangeText={(t) => setV({ ...v, teamNames: t })}
        error={errors.teamNames}
      />
      <TextField
        label="Sector"
        value={v.sector}
        onChangeText={(t) => setV({ ...v, sector: t })}
        error={errors.sector}
        placeholder="e.g. Agritech"
      />
      <TextField
        label="One-paragraph summary"
        value={v.summary}
        onChangeText={(t) => setV({ ...v, summary: t })}
        error={errors.summary}
        multiline
        numberOfLines={4}
      />
      <TextField
        label="Pitch order (optional)"
        value={v.pitchOrder}
        onChangeText={(t) => setV({ ...v, pitchOrder: t.replace(/[^0-9]/g, '') })}
        error={errors.pitchOrder}
        keyboardType="number-pad"
        hint="Jurors see startups in this order."
      />
      <Button label="Save" onPress={save} loading={busy} />
    </FormScreen>
  );
}

/** One startup: details, every juror's evaluation, and reopen / remove. */
export function JuryEntryAdminScreen() {
  const { roundId, entryId } = useLocalSearchParams<{ roundId: string; entryId: string }>();
  const round = useJuryRound(roundId ?? null);
  const jurors = useJurors();
  const router = useRouter();
  const { spacing } = useTheme();
  const [reopenId, setReopenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (round.data === undefined) return <LoadingState />;
  const bundle = round.data;
  const entry = bundle?.entries.find((e) => e.id === entryId);
  if (!bundle || !entry) {
    return (
      <Screen title="Startup" showBack>
        <EmptyState title="Startup not found" />
      </Screen>
    );
  }
  const names = new Map((jurors.data ?? []).map((j) => [j.uid, j.displayName]));
  const scores = bundle.scores.filter((s) => s.entryId === entry.id);
  const closed = bundle.round.status === 'closed';

  const remove = async () => {
    if (!(await confirmAction('Remove this startup?', entry.name, 'Remove', true))) return;
    setBusy(true);
    try {
      await repo.deleteEntry(entry.id);
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const reopen = async (reason: string) => {
    if (!reopenId) return;
    setBusy(true);
    setError(null);
    try {
      await repo.reopenScore({ scoreId: reopenId, reason });
      setReopenId(null);
      notify('Evaluation reopened', 'The jury member has been told and can change their marks.');
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={entry.name} subtitle={entry.sector || undefined} showBack>
      <Card>
        {entry.teamNames ? <KeyValue label="Team" value={entry.teamNames} /> : null}
        {entry.pitchOrder ? <KeyValue label="Pitch order" value={String(entry.pitchOrder)} /> : null}
        {entry.summary ? <AppText>{entry.summary}</AppText> : null}
        {!closed ? (
          <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
            <Button
              label="Edit"
              variant="ghost"
              icon="create-outline"
              fullWidth={false}
              onPress={() =>
                router.push(`/(admin)/jury-entry-form?roundId=${bundle.round.id}&entryId=${entry.id}` as Href)
              }
            />
            {scores.length === 0 ? (
              <Button
                label="Remove"
                variant="ghost"
                icon="trash-outline"
                fullWidth={false}
                onPress={remove}
                disabled={busy}
              />
            ) : null}
          </View>
        ) : null}
      </Card>
      {error ? <Banner tone="danger" title="Could not complete that" message={error} /> : null}
      <SectionHeader title="Evaluations" subtitle="Visible to organisers only" />
      {bundle.round.jurorIds.length === 0 ? <AppText tone="muted">No jury members on this round yet.</AppText> : null}
      {bundle.round.jurorIds.map((jurorId) => {
        const s = scores.find((x) => x.jurorId === jurorId);
        return (
          <Card key={jurorId}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
              <AppText variant="heading" style={{ flex: 1 }}>
                {names.get(jurorId) ?? 'Jury member'}
              </AppText>
              <EntryStateBadge state={s?.status ?? 'not_started'} />
            </View>
            {s && s.status !== 'conflict' ? (
              <>
                {bundle.criteria.map((c) => (
                  <KeyValue
                    key={c.id}
                    label={c.name}
                    value={s.marks[c.id] === undefined ? '—' : `${s.marks[c.id]} / ${c.maxScore}`}
                  />
                ))}
                <KeyValue label="Total" value={`${formatTotal(juryTotal(bundle.criteria, s.marks))} / 100`} />
                {s.comment ? <AppText tone="muted">“{s.comment}”</AppText> : null}
              </>
            ) : null}
            {s?.status === 'conflict' && s.conflictReason ? (
              <AppText tone="muted">Reason: {s.conflictReason}</AppText>
            ) : null}
            {s && s.status !== 'draft' && bundle.round.status === 'open' ? (
              <Button
                label="Reopen for changes"
                variant="ghost"
                icon="refresh-outline"
                fullWidth={false}
                onPress={() => setReopenId(s.id)}
              />
            ) : null}
          </Card>
        );
      })}
      <ReasonDialog
        visible={!!reopenId}
        title="Reopen this evaluation?"
        message="The jury member is notified and their marks go back to draft until they submit again."
        confirmLabel="Reopen"
        busy={busy}
        error={reopenId ? error : null}
        onConfirm={reopen}
        onCancel={() => setReopenId(null)}
      />
    </Screen>
  );
}

// ----------------------------------------------------------------- panel

function CheckRow({
  title,
  subtitle,
  checked,
  onToggle,
  disabled,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  const { colors, radii, spacing, minTouchTarget } = useTheme();
  return (
    <PressableScale
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      onPress={onToggle}
      disabled={disabled}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: minTouchTarget + 8,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.sm,
        borderRadius: radii.lg,
        borderWidth: 1,
        borderColor: checked ? colors.primary : colors.border,
        backgroundColor: checked ? colors.primarySoft : pressed ? colors.surfaceAlt : colors.surface,
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={24}
        color={checked ? colors.primary : colors.textMuted}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="bodyStrong">{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" tone="muted">
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </PressableScale>
  );
}

/** Choose which Jury Members judge this round. */
export function JuryPanelScreen() {
  const { roundId } = useLocalSearchParams<{ roundId: string }>();
  const round = useJuryRound(roundId ?? null);
  const jurors = useJurors();
  if (round.data === undefined || jurors.data === undefined) return <LoadingState />;
  if (!round.data) return <EmptyState title="Round not found" />;
  return <PanelForm key={round.data.round.id} bundle={round.data} jurors={jurors.data} />;
}

function PanelForm({
  bundle,
  jurors,
}: {
  bundle: JuryRoundBundle;
  jurors: { uid: string; displayName: string; email: string; active: boolean }[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>(bundle.round.jurorIds);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toggle = (uid: string) => setSelected((s) => (s.includes(uid) ? s.filter((x) => x !== uid) : [...s, uid]));
  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await repo.setPanel({ roundId: bundle.round.id, jurorIds: selected });
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormScreen title="Jury panel" error={error ?? undefined}>
      <AppText tone="muted">
        Everyone with the Jury Member role is listed. To add someone new, invite them (or change their role) under
        People → choose Jury Member.
      </AppText>
      <Button
        label="Invite a jury member"
        variant="ghost"
        icon="person-add-outline"
        fullWidth={false}
        onPress={() => router.push('/(admin)/invite' as Href)}
      />
      {jurors.length === 0 ? (
        <EmptyState
          icon="people-outline"
          title="No jury members yet"
          message="Invite people with the Jury Member role first."
        />
      ) : (
        jurors.map((j) => (
          <CheckRow
            key={j.uid}
            title={j.displayName}
            subtitle={j.active ? j.email : 'Suspended'}
            checked={selected.includes(j.uid)}
            disabled={!j.active && !selected.includes(j.uid)}
            onToggle={() => toggle(j.uid)}
          />
        ))
      )}
      <Button label={`Save panel (${selected.length})`} onPress={save} loading={busy} />
    </FormScreen>
  );
}

// ---------------------------------------------------------------- import

/** Add approved registrations as startups; founders of the same organisation become one startup. */
export function JuryImportScreen() {
  const { roundId } = useLocalSearchParams<{ roundId: string }>();
  const router = useRouter();
  const candidates = useImportCandidates();
  const round = useJuryRound(roundId ?? null);
  const [selected, setSelected] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const already = useMemo(() => new Set((round.data?.entries ?? []).flatMap((e) => e.registrationIds)), [round.data]);
  const list = (candidates.data ?? []).filter(
    (c) => !already.has(c.id) && (showAll || c.category === 'startup_founder'),
  );

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await repo.importEntries({ roundId: roundId!, registrationIds: selected });
      notify(
        'Startups added',
        `${res.created} new, ${res.updated} updated${res.skipped ? `, ${res.skipped} already in the round` : ''}.`,
      );
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title="Add from registrations" error={error ?? undefined}>
      <AppText tone="muted">
        Approved registrations only. Founders with the same organisation become one startup, with their names listed.
      </AppText>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Button
          label={showAll ? 'Startup founders only' : 'Show all categories'}
          variant="ghost"
          fullWidth={false}
          onPress={() => setShowAll((s) => !s)}
        />
        {list.length ? (
          <Button
            label={selected.length === list.length ? 'Clear selection' : 'Select all'}
            variant="ghost"
            fullWidth={false}
            onPress={() => setSelected(selected.length === list.length ? [] : list.map((c) => c.id))}
          />
        ) : null}
      </View>
      <ResourceView
        resource={candidates}
        isEmpty={() => list.length === 0}
        empty={{
          icon: 'id-card-outline',
          title: 'No approved registrations to add',
          message: 'Approve startup registrations first, or add startups by hand.',
        }}
      >
        {() =>
          list.map((c) => (
            <CheckRow
              key={c.id}
              title={c.organisation ?? c.fullName}
              subtitle={`${c.fullName} · ${REGISTRATION_CATEGORY_LABELS[c.category as RegistrationCategory] ?? c.category} · ${c.referenceCode}`}
              checked={selected.includes(c.id)}
              onToggle={() => setSelected((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : [...s, c.id]))}
            />
          ))
        }
      </ResourceView>
      <Button label={`Add ${selected.length} selected`} onPress={run} loading={busy} disabled={selected.length === 0} />
    </FormScreen>
  );
}
