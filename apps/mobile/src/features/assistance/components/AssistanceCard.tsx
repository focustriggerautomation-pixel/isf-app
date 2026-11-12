import { useState } from 'react';
import { View } from 'react-native';
import { availableAssistanceActions, type AssistanceAction, type AssistanceStatus } from '@isf/shared';
import { AppText, Badge, Button, Card, ReasonDialog, notify, type BadgeTone } from '@/components/ui';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import type { AssistanceModel } from '../models';
import { assistanceRepository } from '../repository';

const STATUS_TONE: Record<AssistanceStatus, BadgeTone> = {
  open: 'info',
  acknowledged: 'info',
  in_progress: 'brand',
  escalated: 'danger',
  resolved: 'success',
  cancelled: 'neutral',
};

const LABEL: Record<AssistanceAction, string> = {
  acknowledge: 'Acknowledge',
  start: 'Start helping',
  escalate: 'Escalate to faculty',
  resolve: 'Mark resolved',
  cancel: 'Cancel request',
  comment: 'Add note',
};

const NEEDS_NOTE: readonly AssistanceAction[] = ['escalate', 'resolve', 'comment'];

/** What the status means, in words a visitor understands. */
const STATUS_HINT: Record<AssistanceStatus, string> = {
  open: 'Waiting for someone to pick it up',
  acknowledged: 'Seen. Help is on the way',
  in_progress: 'Someone is helping now',
  escalated: 'Passed to a faculty coordinator',
  resolved: 'Sorted',
  cancelled: 'Cancelled',
};

/** The usual order of work; the first one available is the main button. */
const FLOW = ['acknowledge', 'start', 'resolve'] as const;

export function AssistanceCard({ request }: { request: AssistanceModel }) {
  const session = useSession();
  const { spacing } = useTheme();
  const [pending, setPending] = useState<AssistanceAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const actions = availableAssistanceActions(
    {
      status: request.status,
      requesterUid: request.requesterUid,
      teamId: request.teamId,
      assignedVolunteerId: request.assignedVolunteerId,
      escalatedToFacultyId: request.escalatedToFacultyId,
    },
    { uid: session.uid, role: session.role, caps: session.caps, scope: session.scope },
  ).filter((a) => a !== 'comment');
  const main = FLOW.find((a) => actions.includes(a));
  const others = actions.filter((a) => a !== main);
  // One main button; with several other choices they wait behind "More options".
  const fold = !!main && others.length > 1;

  const run = async (action: AssistanceAction, note?: string) => {
    setBusy(true);
    try {
      await assistanceRepository.update({ requestId: request.id, action, note: note || undefined });
      setPending(null);
    } catch (e) {
      notify('Could not update request', toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card tone={request.priority === 'urgent' || request.kind === 'incident' ? 'warning' : 'default'}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        <Badge label={request.status.replace('_', ' ').toUpperCase()} tone={STATUS_TONE[request.status]} />
        {request.priority !== 'normal' ? <Badge label={request.priority.toUpperCase()} tone="danger" /> : null}
        {request.kind !== 'assistance' ? <Badge label={request.kind.toUpperCase()} tone="warning" /> : null}
      </View>
      <AppText variant="caption" tone="muted">
        {STATUS_HINT[request.status]}
      </AppText>
      <AppText variant="bodyStrong">{request.description}</AppText>
      <AppText variant="caption" tone="muted">
        {request.requesterUid === session.uid ? 'You' : request.requesterName} · {request.category.replace('_', ' ')}
        {request.createdAt ? ` · ${formatDateTime(request.createdAt)}` : ''}
      </AppText>
      {request.resolution ? <AppText tone="success">Resolution: {request.resolution}</AppText> : null}
      {main ? (
        <Button
          label={LABEL[main]}
          loading={busy && pending === null}
          onPress={() => (NEEDS_NOTE.includes(main) ? setPending(main) : void run(main))}
        />
      ) : null}
      {fold ? (
        <Button
          label={moreOpen ? 'Fewer options' : 'More options'}
          variant="ghost"
          icon={moreOpen ? 'chevron-up' : 'ellipsis-horizontal'}
          onPress={() => setMoreOpen((o) => !o)}
        />
      ) : null}
      {others.length && (!fold || moreOpen) ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
          {others.map((a) => (
            <Button
              key={a}
              label={LABEL[a]}
              variant={a === 'cancel' ? 'ghost' : 'secondary'}
              fullWidth={false}
              style={{ flexGrow: 1 }}
              loading={busy && pending === null}
              onPress={() => (NEEDS_NOTE.includes(a) ? setPending(a) : void run(a))}
            />
          ))}
        </View>
      ) : null}
      <ReasonDialog
        visible={pending !== null}
        title={pending ? LABEL[pending] : ''}
        confirmLabel={pending ? LABEL[pending] : 'Save'}
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={(note) => pending && run(pending, note)}
      />
    </Card>
  );
}
