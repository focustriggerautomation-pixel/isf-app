import { juryTotal, missingMarks } from '@isf/shared';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMemo, useState } from 'react';
import { View } from 'react-native';
import {
  Appear,
  AppText,
  Banner,
  Button,
  Card,
  ChipGroup,
  EmptyState,
  ListRow,
  LoadingState,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
  TextField,
  confirmAction,
  notify,
} from '@/components/ui';
import { NotificationBell } from '@/features/announcements';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { RoleGuide } from '@/navigation/roleGuides';
import { SKY, useTheme } from '@/theme';
import { CountChip } from '@/components/home';
import { RoleHome } from '@/components/sky';
import { PressableScale } from '@/components/ui/motion';
import { OnHeroProvider } from '@/components/ui/onHero';
import { useEventInfo } from '@/features/schedule';
import { eventMoment } from '@/features/schedule/eventMoment';
import { useNow } from '@/lib/time';
import { useJuryEntryCounts, useJuryRound, useJuryRounds, useMyJuryScores } from '../hooks/useJury';
import type { JurorEntryState, JuryEntryModel, JuryRoundBundle, JuryScoreModel } from '../models';
import { juryRepository as repo } from '../repository';
import { EntryStateBadge, formatTotal, MarkPicker, ProgressBar, RoundStatusBadge } from './JuryParts';

const stateOf = (score: JuryScoreModel | undefined): JurorEntryState => score?.status ?? 'not_started';
const isDone = (state: JurorEntryState) => state === 'submitted' || state === 'conflict';

/** One diamond per startup: woven when scored, an ember ring on the next one up (canvas jury home). */
function RoundDiamonds({ done, total, open }: { done: number; total: number; open: boolean }) {
  const { colors } = useTheme();
  const shown = Math.min(total, 24);
  return (
    <View
      aria-hidden
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 11, paddingVertical: 4, paddingHorizontal: 2 }}
    >
      {Array.from({ length: shown }, (_, i) => {
        const scored = i < done;
        const next = i === done && open;
        return (
          <View
            key={i}
            style={{
              width: 11,
              height: 11,
              transform: [{ rotate: '45deg' }],
              backgroundColor: scored ? (open ? SKY.turmeric : colors.primary) : 'transparent',
              borderWidth: scored ? 0 : next ? 1.6 : 1.2,
              borderColor: next ? SKY.ember : open ? 'rgba(252, 251, 248, 0.35)' : colors.knot,
            }}
          />
        );
      })}
    </View>
  );
}

/**
 * The juror's home (canvas "Home: jury (Jury panel)"): the rounds they judge, open rounds first as
 * forest cards with one diamond per startup, then how judging works.
 */
export function JuryHomeScreen() {
  const { uid, displayName } = useSession();
  const router = useRouter();
  const rounds = useJuryRounds();
  const scores = useMyJuryScores(uid);
  const counts = useJuryEntryCounts();
  const info = useEventInfo();
  const now = useNow();
  const { colors, radii, spacing } = useTheme();
  const day = info.data ? eventMoment(info.data, now) : null;
  const eyebrow = day?.phase === 'during' ? `Day ${day.day} of ${day.totalDays}` : (day?.eyebrow ?? null);

  return (
    <RoleHome
      variant="compact"
      seed="jury-home"
      eyebrow={eyebrow}
      title="Jury panel"
      subtitle={displayName ? `Welcome, ${displayName}` : 'Score the startups on your panel'}
      headerRight={<NotificationBell />}
      refreshing={rounds.status === 'loading'}
      onRefresh={rounds.refresh}
      testID="jury-home"
    >
      <ResourceView
        resource={rounds}
        isEmpty={(r) => r.length === 0}
        empty={{
          icon: 'ribbon-outline',
          title: 'No rounds yet',
          message: 'You will get a notification when the organisers open a round for scoring.',
        }}
      >
        {(list) => (
          <View style={{ gap: spacing.md }}>
            {[...list]
              .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open'))
              .map((round, i) => {
                const total = counts.data?.[round.id] ?? 0;
                const done = (scores.data ?? []).filter((s) => s.roundId === round.id && isDone(s.status)).length;
                const open = round.status === 'open';
                const ink = open ? SKY.ivory : colors.text;
                return (
                  <Appear key={round.id} index={i}>
                    <OnHeroProvider value={open}>
                      <PressableScale
                        accessibilityRole="button"
                        onPress={() => router.push(`/(jury)/round/${round.id}` as Href)}
                        accessibilityLabel={`${round.name}. ${done} of ${total} startups scored`}
                        testID={`jury-round-${round.id}`}
                        style={{
                          padding: 14,
                          gap: 6,
                          borderRadius: radii.lg,
                          backgroundColor: open ? colors.hero : colors.surface,
                          borderWidth: open ? 0 : 1,
                          borderColor: colors.border,
                        }}
                      >
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
                          <AppText
                            variant="person"
                            style={{ flex: 1, color: ink, fontSize: open ? 19 : 16, lineHeight: open ? 25 : 21 }}
                          >
                            {round.name}
                          </AppText>
                          {open ? <CountChip label="Open" tone="ember" /> : <RoundStatusBadge status={round.status} />}
                        </View>
                        {round.description ? (
                          <AppText variant="caption" style={{ color: open ? SKY.lichen : colors.textMuted }}>
                            {round.description}
                          </AppText>
                        ) : null}
                        <RoundDiamonds done={done} total={total} open={open} />
                        <AppText variant="label" style={{ fontSize: 13, color: ink }}>
                          {done} of {total} startups scored
                          {open && total > done ? (
                            <AppText variant="label" style={{ fontSize: 13, color: SKY.turmeric }}>
                              {' '}
                              · tap to continue
                            </AppText>
                          ) : null}
                        </AppText>
                      </PressableScale>
                    </OnHeroProvider>
                  </Appear>
                );
              })}
          </View>
        )}
      </ResourceView>
      <RoleGuide role="jury" />
    </RoleHome>
  );
}

type Filter = 'todo' | 'done' | 'all';

/** The startups in one round, with the juror's status for each. */
export function JuryRoundScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const round = useJuryRound(id ?? null);
  return (
    <Screen title="Startups" showBack refreshing={round.status === 'loading'} onRefresh={round.refresh}>
      <ResourceView
        resource={round}
        isEmpty={(b) => !b}
        empty={{ icon: 'lock-closed-outline', title: 'Round not available', message: 'It may not be open yet.' }}
      >
        {(bundle) => <RoundEntries bundle={bundle!} />}
      </ResourceView>
    </Screen>
  );
}

function RoundEntries({ bundle }: { bundle: JuryRoundBundle }) {
  const router = useRouter();
  const { uid } = useSession();
  const { spacing } = useTheme();
  const [filter, setFilter] = useState<Filter>('todo');
  const mine = useMemo(
    () => new Map(bundle.scores.filter((s) => s.jurorId === uid).map((s) => [s.entryId, s])),
    [bundle, uid],
  );
  const done = bundle.entries.filter((e) => isDone(stateOf(mine.get(e.id)))).length;
  const shown = bundle.entries.filter((e) => {
    const d = isDone(stateOf(mine.get(e.id)));
    return filter === 'all' || (filter === 'done' ? d : !d);
  });
  const total = bundle.entries.length;

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <AppText variant="heading" style={{ flex: 1 }}>
            {bundle.round.name}
          </AppText>
          <RoundStatusBadge status={bundle.round.status} />
        </View>
        <ProgressBar value={total ? done / total : 0} label={`${done} of ${total} scored`} />
        <AppText variant="label">
          {done} of {total} startups scored
        </AppText>
        <AppText variant="caption" tone="muted">
          Criteria: {bundle.criteria.map((c) => `${c.name} ${c.weight}%`).join(' · ')}
        </AppText>
      </Card>
      {bundle.round.status === 'closed' ? (
        <Banner tone="info" title="Scoring has closed" message="Your evaluations for this round are read-only." />
      ) : done === total && total > 0 ? (
        <Banner
          tone="success"
          title="All startups scored"
          message="Thank you. The organisers can now see your marks."
        />
      ) : null}
      <ChipGroup
        accessibilityLabel="Show startups"
        options={[
          { value: 'todo', label: `To score (${total - done})` },
          { value: 'done', label: `Done (${done})` },
          { value: 'all', label: 'All' },
        ]}
        selected={[filter]}
        onToggle={setFilter}
      />
      {shown.length === 0 ? (
        <EmptyState
          icon="checkmark-done-outline"
          title={filter === 'todo' ? 'Nothing left to score' : 'Nothing here yet'}
        />
      ) : (
        shown.map((entry, i) => {
          const score = mine.get(entry.id);
          const state = stateOf(score);
          const total = score && state === 'submitted' ? juryTotal(bundle.criteria, score.marks) : null;
          return (
            <Appear key={entry.id} index={i}>
              <ListRow
                title={`${entry.pitchOrder ? `${entry.pitchOrder}. ` : ''}${entry.name}`}
                subtitle={[entry.sector, entry.teamNames].filter(Boolean).join(' · ') || null}
                meta={total !== null ? `Your total: ${formatTotal(total)} / 100` : null}
                right={<EntryStateBadge state={state} />}
                onPress={() => router.push(`/(jury)/score/${entry.id}?roundId=${bundle.round.id}` as Href)}
                testID={`jury-entry-${entry.id}`}
              />
            </Appear>
          );
        })
      )}
    </View>
  );
}

/** Mark one startup on every criterion, with a running total; save a draft or submit. */
export function JuryScoreScreen() {
  const { entryId, roundId } = useLocalSearchParams<{ entryId: string; roundId: string }>();
  const round = useJuryRound(roundId ?? null);
  const { uid } = useSession();
  if (round.data === undefined) return <LoadingState />;
  const bundle = round.data;
  const entry = bundle?.entries.find((e) => e.id === entryId);
  if (!bundle || !entry) {
    return (
      <Screen title="Evaluation" showBack>
        <EmptyState icon="lock-closed-outline" title="Startup not available" />
      </Screen>
    );
  }
  const score = bundle.scores.find((s) => s.entryId === entry.id && s.jurorId === uid);
  // Remount when the saved evaluation changes (another device, or reopened by the organisers).
  return <ScoreForm key={`${score?.id ?? 'new'}:${score?.version ?? 0}`} bundle={bundle} entry={entry} score={score} />;
}

function ScoreForm({
  bundle,
  entry,
  score,
}: {
  bundle: JuryRoundBundle;
  entry: JuryEntryModel;
  score?: JuryScoreModel;
}) {
  const router = useRouter();
  const { uid } = useSession();
  const { colors, spacing } = useTheme();
  const [marks, setMarks] = useState<Record<string, number>>(score?.marks ?? {});
  const [comment, setComment] = useState(score?.comment ?? '');
  const [busy, setBusy] = useState<'draft' | 'submit' | 'conflict' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflictOpen, setConflictOpen] = useState(false);

  const state = stateOf(score);
  const open = bundle.round.status === 'open';
  const editable = open && (state === 'not_started' || state === 'draft');
  const total = juryTotal(bundle.criteria, marks);
  const missing = missingMarks(bundle.criteria, marks);

  /** The next startup this juror still has to score, in pitch order. */
  const next = bundle.entries.find((e) => {
    if (e.id === entry.id) return false;
    const s = bundle.scores.find((x) => x.entryId === e.id && x.jurorId === uid);
    return !s || s.status === 'draft';
  });

  const save = async (submit: boolean) => {
    if (submit) {
      if (missing.length) {
        setError(`Give a mark for: ${missing.map((c) => c.name).join(', ')}.`);
        return;
      }
      const ok = await confirmAction(
        'Submit your evaluation?',
        `Total ${formatTotal(total)} / 100 for ${entry.name}. Submitted marks are final unless the organisers reopen them.`,
        'Submit',
      );
      if (!ok) return;
    }
    setBusy(submit ? 'submit' : 'draft');
    setError(null);
    try {
      await repo.saveScore({ entryId: entry.id, marks, comment, submit, expectedVersion: score?.version });
      if (submit) haptics.success();
      if (submit) {
        if (next) router.replace(`/(jury)/score/${next.id}?roundId=${bundle.round.id}` as Href);
        else {
          notify('All done', 'You have scored every startup in this round. Thank you!');
          router.back();
        }
      } else {
        notify('Draft saved', 'You can come back and finish it any time while the round is open.');
      }
    } catch (e) {
      setError(toUserMessage(e));
      haptics.error();
    } finally {
      setBusy(null);
    }
  };

  const declareConflict = async (reason: string) => {
    setBusy('conflict');
    setError(null);
    try {
      await repo.declareConflict({ entryId: entry.id, reason });
      setConflictOpen(false);
      router.back();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Screen
      title={entry.pitchOrder ? `${entry.pitchOrder}. ${entry.name}` : entry.name}
      subtitle={
        [entry.sector, entry.teamNames ? `Team: ${entry.teamNames}` : null].filter(Boolean).join('. ') || undefined
      }
      showBack
      testID="jury-score-screen"
      footer={
        editable ? (
          <View style={{ gap: spacing.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <View>
                <AppText variant="caption" tone="muted">
                  Weighted total
                </AppText>
                <AppText variant="label" style={{ color: missing.length ? colors.warning : colors.success }}>
                  {missing.length ? `${missing.length} criteria left` : 'All criteria marked'}
                </AppText>
              </View>
              <AppText variant="figure" accessibilityLabel={`Total ${formatTotal(total)} out of 100`}>
                {formatTotal(total)}
                <AppText variant="body" tone="muted">
                  {' '}
                  / 100
                </AppText>
              </AppText>
            </View>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button
                label="Save draft"
                variant="secondary"
                onPress={() => save(false)}
                loading={busy === 'draft'}
                disabled={!!busy}
                style={{ flex: 1, borderRadius: 999 }}
                testID="jury-save-draft"
              />
              {/* Looks quiet until every criterion is marked; pressing it early says what is missing. */}
              <Button
                label="Submit"
                onPress={() => save(true)}
                loading={busy === 'submit'}
                disabled={!!busy}
                style={[
                  { flex: 1, borderRadius: 999 },
                  missing.length
                    ? { backgroundColor: colors.neutralBg, borderColor: colors.neutralBg, boxShadow: undefined }
                    : null,
                ]}
                testID="jury-submit"
              />
            </View>
          </View>
        ) : undefined
      }
    >
      {entry.teamNames || entry.summary ? (
        <Card>
          {entry.teamNames ? <AppText variant="label">{entry.teamNames}</AppText> : null}
          {entry.summary ? <AppText>{entry.summary}</AppText> : null}
        </Card>
      ) : null}
      {error ? <Banner tone="danger" title="Not saved" message={error} /> : null}
      {state === 'submitted' ? (
        <Banner
          tone="success"
          title={`Submitted · ${formatTotal(total)} / 100`}
          message="Your marks are final. Ask the organisers if you need to change them."
        />
      ) : state === 'conflict' ? (
        <Banner
          tone="info"
          title="Conflict of interest declared"
          message={score?.conflictReason ? `You are not scoring this startup: ${score.conflictReason}` : undefined}
        />
      ) : !open ? (
        <Banner tone="info" title="Scoring is closed" message="This round no longer accepts marks." />
      ) : null}

      {state !== 'conflict' ? (
        <View>
          {bundle.criteria.map((c, i) => (
            <View
              key={c.id}
              testID={`criterion-${c.id}`}
              style={{ paddingVertical: spacing.md, borderBottomWidth: 1, borderColor: colors.border, gap: 2 }}
            >
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <AppText variant="label" style={{ fontSize: 15 }}>
                  {i + 1}. {c.name}
                </AppText>
                <AppText variant="caption" tone="muted" style={{ flex: 1 }}>
                  weight {c.weight}
                </AppText>
                {marks[c.id] === undefined ? (
                  <AppText variant="label" style={{ color: colors.warning }}>
                    Not marked
                  </AppText>
                ) : (
                  <AppText variant="label" style={{ fontVariant: ['tabular-nums'] }}>
                    {marks[c.id]} / {c.maxScore}
                  </AppText>
                )}
              </View>
              {c.description ? (
                <AppText variant="caption" tone="muted">
                  {c.description}
                </AppText>
              ) : null}
              <MarkPicker
                label={c.name}
                max={c.maxScore}
                value={marks[c.id]}
                disabled={!editable}
                onChange={(v) => {
                  setMarks((m) => ({ ...m, [c.id]: v }));
                  setError(null);
                }}
              />
            </View>
          ))}
        </View>
      ) : null}

      {state !== 'conflict' ? (
        <TextField
          label="Comments for the organisers (optional)"
          value={comment}
          onChangeText={setComment}
          editable={editable}
          multiline
          numberOfLines={4}
          maxLength={2000}
          hint="Strengths, concerns, questions you would ask."
        />
      ) : null}

      {editable ? (
        <>
          <SectionHeader title="Can’t judge this one?" />
          <Button
            label="Declare a conflict of interest"
            variant="ghost"
            icon="hand-left-outline"
            onPress={() => setConflictOpen(true)}
            disabled={!!busy}
          />
        </>
      ) : null}

      <ReasonDialog
        visible={conflictOpen}
        title="Declare a conflict of interest"
        message="You will not score this startup. The organisers see your reason."
        confirmLabel="Declare conflict"
        busy={busy === 'conflict'}
        error={conflictOpen ? error : null}
        onConfirm={declareConflict}
        onCancel={() => setConflictOpen(false)}
      />
    </Screen>
  );
}
