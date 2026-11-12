import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  HELPDESK_INCIDENT_SEVERITIES,
  HELPDESK_MODE_LABELS,
  HELPDESK_MODE_MEANING,
  HELPDESK_MODES,
  HELPDESK_PLAYBOOK_LABELS,
  HELPDESK_PLAYBOOKS,
  reviewOverdue,
  type HelpdeskIncident,
  type HelpdeskIncidentInput,
  type HelpdeskIncidentSeverity,
  type HelpdeskMode,
  type HelpdeskPlaybook,
} from '@isf/shared';
import { AppText, Badge, Banner, Button, Card, ChipGroup, ReasonDialog, TextField } from '@/components/ui';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';

const SEVERITY_TONE = { minor: 'neutral', major: 'warning', critical: 'danger' } as const;
const STATUS_TONE = { open: 'danger', resolved: 'warning', reviewed: 'success' } as const;

/**
 * Switch the Help Desk's running mode during an incident (HDP-11 section 4; HDP-23 playbooks P4 and
 * P6). Super Admin only; everyone else sees the mode and who to ask.
 */
export function HelpdeskModeCard({
  mode,
  reason,
  setAt,
  onChanged,
}: {
  mode: HelpdeskMode;
  reason: string | null;
  setAt: string | null;
  onChanged: () => void;
}) {
  const session = useSession();
  const { spacing } = useTheme();
  const [picked, setPicked] = useState<HelpdeskMode | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mayChange = session.role === 'super_admin';

  const confirm = async (why: string) => {
    if (!picked) return;
    setBusy(true);
    setError(null);
    try {
      await repo.setHelpdeskMode(picked, why);
      setPicked(null);
      onChanged();
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Mode</AppText>
      <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge label={HELPDESK_MODE_LABELS[mode]} tone={mode === 'normal' ? 'success' : 'warning'} />
        {setAt ? (
          <AppText variant="caption" tone="muted">
            since {formatDateTime(setAt)}
          </AppText>
        ) : null}
      </View>
      <AppText variant="caption" tone="muted">
        {HELPDESK_MODE_MEANING[mode]}
      </AppText>
      {reason ? (
        <AppText variant="caption" tone="muted">
          Reason: {reason}
        </AppText>
      ) : null}
      {error ? <Banner tone="danger" title="Not switched" message={error} /> : null}
      {mayChange ? (
        <View style={{ gap: spacing.sm }}>
          {HELPDESK_MODES.filter((m) => m !== mode).map((m) => (
            <Button
              key={m}
              label={`Switch to ${HELPDESK_MODE_LABELS[m]}`}
              variant="secondary"
              icon="swap-horizontal-outline"
              onPress={() => setPicked(m)}
            />
          ))}
        </View>
      ) : (
        <AppText variant="caption" tone="muted">
          Only Super Admin can switch the mode.
        </AppText>
      )}
      <ReasonDialog
        visible={picked !== null}
        title={`Switch to ${picked ? HELPDESK_MODE_LABELS[picked] : ''}?`}
        message={picked ? HELPDESK_MODE_MEANING[picked] : ''}
        confirmLabel="Switch"
        destructive={picked !== 'normal'}
        busy={busy}
        onCancel={() => setPicked(null)}
        onConfirm={confirm}
      />
    </Card>
  );
}

/** Only the fields the api takes; an incident read back carries more (event, timestamps). */
const toInput = (i: HelpdeskIncident, over: Partial<HelpdeskIncidentInput>): HelpdeskIncidentInput => ({
  id: i.id,
  playbook: i.playbook,
  severity: i.severity,
  status: i.status,
  summary: i.summary,
  detail: i.detail,
  traceId: i.traceId,
  packVersion: i.packVersion,
  modeUsed: (i.modeUsed as HelpdeskMode | null) ?? null,
  review: i.review,
  ...over,
});

const EMPTY = {
  playbook: 'P1' as HelpdeskPlaybook,
  severity: 'major' as HelpdeskIncidentSeverity,
  summary: '',
  detail: '',
  traceId: '',
};

/** The event-day incident log (HDP-23 sections 3 and 4): the phase's exit criterion. */
export function HelpdeskIncidentsCard({ mode }: { mode: HelpdeskMode }) {
  const { spacing } = useTheme();
  const [list, setList] = useState<HelpdeskIncident[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [nonce, setNonce] = useState(0);
  const [draft, setDraft] = useState<typeof EMPTY | null>(null);
  const [review, setReview] = useState<HelpdeskIncident | null>(null);

  useEffect(() => {
    let live = true;
    repo
      .listHelpdeskIncidents()
      .then(
        (r) => live && (setList(r.incidents), setError(null)),
        (e: unknown) => live && setError(toUserMessage(e)),
      )
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [nonce]);
  const reload = () => {
    setBusy(true);
    setNonce((n) => n + 1);
  };

  const save = async (i: HelpdeskIncidentInput) => {
    setBusy(true);
    setError(null);
    try {
      await repo.saveHelpdeskIncident(i);
      reload();
    } catch (e) {
      setError(toUserMessage(e));
      setBusy(false);
    }
  };

  return (
    <Card>
      <AppText variant="heading">Incident log</AppText>
      <AppText variant="caption" tone="muted">
        One entry per incident, with the playbook followed and the blameless review within 3 days.
      </AppText>
      {error ? <Banner tone="danger" title="Not done" message={error} /> : null}

      {draft ? (
        <View style={{ gap: spacing.sm }}>
          <ChipGroup
            options={HELPDESK_PLAYBOOKS.map((p) => ({ value: p, label: HELPDESK_PLAYBOOK_LABELS[p] }))}
            selected={[draft.playbook]}
            onToggle={(p) => setDraft({ ...draft, playbook: p as HelpdeskPlaybook })}
            accessibilityLabel="Playbook"
          />
          <ChipGroup
            options={HELPDESK_INCIDENT_SEVERITIES.map((s) => ({ value: s, label: s }))}
            selected={[draft.severity]}
            onToggle={(s) => setDraft({ ...draft, severity: s as HelpdeskIncidentSeverity })}
            accessibilityLabel="Severity"
          />
          <TextField
            label="What happened"
            required
            value={draft.summary}
            onChangeText={(t) => setDraft({ ...draft, summary: t })}
          />
          <TextField
            label="Detail"
            multiline
            value={draft.detail}
            onChangeText={(t) => setDraft({ ...draft, detail: t })}
          />
          <TextField
            label="Trace ID"
            hint="From the reply the person saw, if there is one"
            value={draft.traceId}
            onChangeText={(t) => setDraft({ ...draft, traceId: t })}
          />
          <Button
            label="Open the incident"
            icon="add-circle-outline"
            loading={busy}
            onPress={async () => {
              await save({
                playbook: draft.playbook,
                severity: draft.severity,
                status: 'open',
                summary: draft.summary,
                detail: draft.detail,
                traceId: draft.traceId.trim() || null,
                packVersion: null,
                modeUsed: mode,
                review: null,
              });
              setDraft(null);
            }}
          />
          <Button label="Cancel" variant="ghost" onPress={() => setDraft(null)} />
        </View>
      ) : (
        <Button label="New incident" icon="add-circle-outline" onPress={() => setDraft({ ...EMPTY })} />
      )}

      {list.length === 0 ? (
        <AppText variant="caption" tone="muted">
          No incidents recorded.
        </AppText>
      ) : null}
      {list.map((i) => (
        <View key={i.id} style={{ gap: spacing.xs }}>
          <View style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'center', flexWrap: 'wrap' }}>
            <Badge label={i.status} tone={STATUS_TONE[i.status]} />
            <Badge label={i.severity} tone={SEVERITY_TONE[i.severity]} />
            <AppText variant="caption" tone="muted">
              {HELPDESK_PLAYBOOK_LABELS[i.playbook]} · {formatDateTime(i.startedAt)}
            </AppText>
            {reviewOverdue(i) ? <Badge label="Review overdue" tone="danger" /> : null}
          </View>
          <AppText variant="label">{i.summary}</AppText>
          {i.detail ? (
            <AppText variant="caption" tone="muted">
              {i.detail}
            </AppText>
          ) : null}
          {i.traceId ? (
            <AppText variant="caption" tone="muted">
              Trace {i.traceId}
            </AppText>
          ) : null}
          {i.review ? (
            <AppText variant="caption" tone="muted">
              Review: {i.review}
            </AppText>
          ) : null}
          {i.status === 'open' ? (
            <Button
              label="Mark resolved"
              variant="secondary"
              onPress={() => save(toInput(i, { status: 'resolved' }))}
            />
          ) : null}
          {i.status === 'resolved' ? (
            <Button label="Add the review" variant="secondary" onPress={() => setReview(i)} />
          ) : null}
        </View>
      ))}

      <ReasonDialog
        visible={review !== null}
        title="Blameless review"
        message="What happened, how it was found, what fixed it, and what to change (HDP-23 section 4)."
        confirmLabel="Save the review"
        busy={busy}
        onCancel={() => setReview(null)}
        onConfirm={async (text) => {
          if (!review) return;
          await save(toInput(review, { status: 'reviewed', review: text }));
          setReview(null);
        }}
      />
    </Card>
  );
}
