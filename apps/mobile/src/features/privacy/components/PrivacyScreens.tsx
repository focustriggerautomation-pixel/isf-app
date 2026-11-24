import { useMemo, useState } from 'react';
import { Linking } from 'react-native';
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
  confirmAction,
} from '@/components/ui';
import { appEnv } from '@/lib/env';
import { toUserMessage } from '@/lib/errors';
import { newOperationId } from '@/lib/ids';
import { useCachedLiveQuery, useOptionalWriteQueue } from '@/lib/offline';
import { useTheme } from '@/theme';
import { useAuth, useSession } from '@/features/auth';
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

/** Where privacy and deletion requests go (owner decision, 24 Nov 2026). */
export const PRIVACY_CONTACT_EMAIL = 'focustriggerautomation@gmail.com';

const openPolicyOnline = () => {
  if (appEnv.privacyPolicyUrl) Linking.openURL(appEnv.privacyPolicyUrl).catch(() => {});
};

/** Privacy and your data (R-10, HDP-18): notice, WhatsApp updates consent, data requests. */
export function PrivacyScreen() {
  const session = useSession();
  const { signOut } = useAuth();
  const queue = useOptionalWriteQueue();
  const subscribeConsent = useMemo(() => repo.subscribeWhatsAppConsent(session.uid), [session.uid]);
  const consent = useCachedLiveQuery({ subscribe: subscribeConsent, deps: [session.uid] });
  const subscribeMine = useMemo(() => repo.subscribeRequests(session.uid), [session.uid]);
  const requests = useCachedLiveQuery({ subscribe: subscribeMine, deps: [session.uid] });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [showPolicy, setShowPolicy] = useState(false);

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

  const onDeleteAccount = async () => {
    const confirmed = await confirmAction(
      'Delete your account?',
      'This permanently deletes your credentials, profile, active pass, and notification tokens. This action cannot be undone.',
      'Delete Account',
      true,
    );
    if (!confirmed) return;
    setBusy(true);
    setMessage(null);
    try {
      await repo.deleteAccount({ confirmation: 'DELETE' });
      await queue?.clear();
      await signOut();
    } catch (e) {
      setMessage({ tone: 'danger', text: toUserMessage(e) });
      setBusy(false);
    }
  };

  const on = consent.data === true;

  return (
    <Screen title="Privacy and your data" showBack testID="privacy-screen">
      {message ? <Banner tone={message.tone} title={message.text} /> : null}
      <Card>
        <AppText variant="heading">Privacy Policy & Protection</AppText>
        <AppText tone="muted">
          ISF collects your name, email, and registration details solely to issue passes, manage check-in, and
          coordinate tasks. Your data is encrypted in transit and at rest, and is never sold or shared with third-party
          advertisers.
        </AppText>
        <Button
          label={showPolicy ? 'Hide the full privacy policy' : 'Read the full privacy policy'}
          variant="ghost"
          onPress={() => setShowPolicy((v) => !v)}
        />
        {appEnv.privacyPolicyUrl ? (
          <Button label="View full policy online" variant="ghost" onPress={openPolicyOnline} />
        ) : null}
      </Card>
      {showPolicy ? <PrivacyPolicyBody /> : null}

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

      <SectionHeader title="Account deletion" />
      <Card tone="danger">
        <AppText variant="bodyStrong">Delete account and data</AppText>
        <AppText tone="muted">
          Permanently delete your login account, credentials, personal profile, and notification tokens. Active event
          passes will be cancelled. This action cannot be undone.
        </AppText>
        <Button
          label="Delete my account"
          variant="danger"
          loading={busy}
          onPress={onDeleteAccount}
          testID="delete-account-button"
        />
      </Card>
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

/** Standalone unauthenticated Privacy Policy screen accessible without signing in. */
export function PublicPrivacyScreen() {
  return (
    <Screen
      title="Privacy Policy"
      subtitle="How ISF protects and handles your information"
      showBack
      testID="public-privacy-screen"
    >
      <PrivacyPolicyBody />
    </Screen>
  );
}

/** The privacy policy itself, shown signed out (PublicPrivacyScreen) and signed in (PrivacyScreen). */
function PrivacyPolicyBody() {
  const { spacing } = useTheme();
  return (
    <>
      <Card>
        <AppText variant="heading">Overview & Scope</AppText>
        <AppText tone="muted">
          International Startup Foundation (ISF) is committed to protecting your personal data in accordance with the
          Digital Personal Data Protection (DPDP) Act 2023 and Google Play User Data policies.
        </AppText>
      </Card>

      <SectionHeader title="Data We Collect" />
      <Card>
        <AppText variant="bodyStrong">Account & Registration</AppText>
        <AppText tone="muted">
          Full name, email address, password, college/organization, and attendee category to issue digital passes and
          authenticate access.
        </AppText>
        <AppText variant="bodyStrong" style={{ marginTop: spacing.sm }}>
          Task Evidence Photos
        </AppText>
        <AppText tone="muted">
          Photographs submitted by assigned volunteers and leads to verify completion of operational duties.
        </AppText>
        <AppText variant="bodyStrong" style={{ marginTop: spacing.sm }}>
          Notification Tokens
        </AppText>
        <AppText tone="muted">
          Device push tokens to deliver schedule updates, announcements, and urgent notifications.
        </AppText>
      </Card>

      <SectionHeader title="Security & Sharing" />
      <Card>
        <AppText tone="muted">
          All data is encrypted in transit (TLS 1.3) and at rest (AES-256). We never sell, rent, or trade your personal
          data with third-party advertisers.
        </AppText>
      </Card>

      <SectionHeader title="Your Rights & Account Deletion" />
      <Card>
        <AppText tone="muted">
          You can request access, correction, or permanent deletion of your account and personal data at any time
          through the app or by emailing{' '}
          <AppText
            tone="primary"
            accessibilityRole="link"
            onPress={() => Linking.openURL(`mailto:${PRIVACY_CONTACT_EMAIL}`).catch(() => {})}
          >
            {PRIVACY_CONTACT_EMAIL}
          </AppText>
          .
        </AppText>
        {appEnv.privacyPolicyUrl ? (
          <Button label="Read complete online policy" variant="secondary" onPress={openPolicyOnline} />
        ) : null}
      </Card>
    </>
  );
}
