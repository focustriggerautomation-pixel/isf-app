import { useMemo, useState } from 'react';
import type { DataRequestKind, DataRequestModel, DataRequestStatus } from '@isf/shared';
import {
  AppText,
  Badge,
  Banner,
  Button,
  Card,
  ReasonDialog,
  ResourceView,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { newOperationId } from '@/lib/ids';
import { useCachedLiveQuery } from '@/lib/offline';
import { useSession } from '@/features/auth';
import { privacyRepository as repo } from '../repository';

const KIND_LABELS: Record<DataRequestKind, string> = {
  export: 'A copy of my data',
  delete: 'Delete my data',
  correct: 'Correct my data',
};
const STATUS_LABELS: Record<DataRequestStatus, string> = {
  open: 'Received',
  in_progress: 'Being handled',
  done: 'Done',
  rejected: 'Not possible',
};
const when = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));

/** Privacy and your data (R-10, HDP-18): notice, WhatsApp updates consent, data requests. */
export function PrivacyScreen() {
  const session = useSession();
  const subscribeConsent = useMemo(() => repo.subscribeWhatsAppConsent(session.uid), [session.uid]);
  const consent = useCachedLiveQuery({ subscribe: subscribeConsent, deps: [session.uid] });
  const subscribeMine = useMemo(() => repo.subscribeRequests(session.uid), [session.uid]);
  const requests = useCachedLiveQuery({ subscribe: subscribeMine, deps: [session.uid] });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await work();
      setMessage({ tone: 'success', text: done });
      consent.refresh();
      requests.refresh();
    } catch (e) {
      setMessage({ tone: 'danger', text: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };
  const on = consent.data === true;

  return (
    <Screen title="Privacy and your data" showBack testID="privacy-screen">
      {message ? <Banner tone={message.tone} title={message.text} /> : null}
      <Card>
        <AppText variant="heading">Privacy notice</AppText>
        <AppText tone="muted">
          ISF will publish its privacy notice here: what is collected, why, for how long and who to contact. Until then,
          only the data needed to run the event is used.
        </AppText>
      </Card>

      <SectionHeader title="WhatsApp updates" />
      <Card>
        <AppText>
          {on
            ? 'You agreed to receive event updates on WhatsApp.'
            : 'You do not receive event updates on WhatsApp. This is separate from verifying your number.'}
        </AppText>
        <Button
          label={on ? 'Stop WhatsApp updates' : 'Receive WhatsApp updates'}
          variant={on ? 'secondary' : 'primary'}
          loading={busy}
          onPress={() =>
            void act(
              () => repo.setConsent({ purpose: 'whatsapp_updates', granted: !on }),
              on ? 'WhatsApp updates are off.' : 'WhatsApp updates are on.',
            )
          }
        />
      </Card>

      <SectionHeader title="Your data" />
      {(Object.keys(KIND_LABELS) as DataRequestKind[]).map((kind) => (
        <Button
          key={kind}
          label={`Request: ${KIND_LABELS[kind]}`}
          variant="secondary"
          disabled={busy}
          onPress={() =>
            void act(
              () => repo.request({ kind, operationId: newOperationId() }),
              'Request received. The event team will contact you.',
            )
          }
        />
      ))}
      <ResourceView resource={requests} isEmpty={(all) => all.length === 0} empty={{ title: 'No requests yet' }}>
        {(all) => all.map((r) => <RequestCard key={r.id} r={r} />)}
      </ResourceView>
    </Screen>
  );
}

function RequestCard({ r, children }: { r: DataRequestModel; children?: React.ReactNode }) {
  return (
    <Card testID={`request-${r.id}`}>
      <AppText variant="bodyStrong">{KIND_LABELS[r.kind]}</AppText>
      <Badge
        label={STATUS_LABELS[r.status]}
        tone={r.status === 'done' ? 'success' : r.status === 'rejected' ? 'danger' : 'warning'}
      />
      <AppText variant="caption" tone="muted">
        Asked {when(r.createdAt)}
        {r.handledAt ? ` · updated ${when(r.handledAt)}` : ''}
      </AppText>
      {children}
    </Card>
  );
}

/** Super Admin: data requests, handled by the privacy process; every change is audited with a reason. */
export function DataRequestsScreen() {
  const subscribeAll = useMemo(() => repo.subscribeRequests(), []);
  const requests = useCachedLiveQuery({ subscribe: subscribeAll });
  const [pending, setPending] = useState<{ r: DataRequestModel; status: 'in_progress' | 'done' | 'rejected' } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Screen title="Data requests" subtitle="Copies, corrections and deletions people asked for" showBack>
      {error ? <Banner tone="danger" title={error} /> : null}
      <ResourceView resource={requests} isEmpty={(all) => all.length === 0} empty={{ title: 'No requests' }}>
        {(all) =>
          all.map((r) => (
            <RequestCard key={r.id} r={r}>
              <AppText variant="caption" tone="muted" selectable>
                Account: {r.userId}
              </AppText>
              {r.status === 'open' || r.status === 'in_progress' ? (
                <>
                  {r.status === 'open' ? (
                    <Button
                      label="Mark being handled"
                      variant="secondary"
                      onPress={() => setPending({ r, status: 'in_progress' })}
                    />
                  ) : null}
                  <Button label="Mark done" onPress={() => setPending({ r, status: 'done' })} />
                  <Button label="Not possible" variant="ghost" onPress={() => setPending({ r, status: 'rejected' })} />
                </>
              ) : null}
            </RequestCard>
          ))
        }
      </ResourceView>
      <ReasonDialog
        visible={!!pending}
        title="Update this request?"
        message="The reason is kept in the audit history."
        confirmLabel="Update"
        busy={busy}
        onCancel={() => setPending(null)}
        onConfirm={(reason) => {
          const p = pending!;
          setPending(null);
          setBusy(true);
          setError(null);
          void repo
            .update({ id: p.r.id, status: p.status, reason })
            .then(() => requests.refresh())
            .catch((e: unknown) => setError(toUserMessage(e)))
            .finally(() => setBusy(false));
        }}
      />
    </Screen>
  );
}
