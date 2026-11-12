import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  allowedRegistrationTargets,
  REGISTRATION_CATEGORY_LABELS,
  REGISTRATION_STATUS_LABELS,
  type RegistrationStatus,
} from '@isf/shared';
import {
  AppText,
  Banner,
  Button,
  Card,
  CheckInBadge,
  KeyValue,
  ReasonDialog,
  RegistrationStatusBadge,
  ResourceView,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { useSession } from '@/features/auth';
import { checkinRepository } from '@/features/checkin';
import { toUserMessage } from '@/lib/errors';
import { formatDateTime } from '@/lib/time';
import { useTheme } from '@/theme';
import { useRegistration, useRegistrationContact, useRegistrationHistory } from '../hooks/useRegistrations';
import { registrationsRepository } from '../repository';

const NEEDS_REASON: readonly RegistrationStatus[] = ['rejected', 'cancelled', 'under_review'];

/** Super Admin: review a registration, change its status, see history. */
export function RegistrationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const router = useRouter();
  const { spacing } = useTheme();
  const reg = useRegistration(id ?? null);
  const contact = useRegistrationContact(id ?? null);
  const history = useRegistrationHistory(id ?? null);
  const [target, setTarget] = useState<RegistrationStatus | null>(null);
  const [reversing, setReversing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const change = async (to: RegistrationStatus, reason?: string) => {
    if (!reg.data) return;
    setBusy(true);
    setError(null);
    try {
      await registrationsRepository.changeStatus({
        registrationId: reg.data.id,
        toStatus: to,
        reason: reason || undefined,
        expectedVersion: reg.data.version,
      });
      setTarget(null);
    } catch (e) {
      setError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Registration" showBack onRefresh={reg.refresh}>
      <ResourceView resource={reg}>
        {(r) =>
          !r ? (
            <Banner tone="warning" title="Registration not found" />
          ) : (
            <View style={{ gap: spacing.md }}>
              <Card>
                <View style={{ flexDirection: 'row', gap: spacing.sm, flexWrap: 'wrap' }}>
                  <RegistrationStatusBadge status={r.status} />
                  <CheckInBadge status={r.checkInStatus} />
                </View>
                <AppText variant="heading">{r.fullName}</AppText>
                <KeyValue label="Reference" value={r.referenceCode} />
                <KeyValue label="Category" value={REGISTRATION_CATEGORY_LABELS[r.category]} />
                <KeyValue label="Organisation" value={r.organisation} />
                <KeyValue label="Source" value={r.sourceSystem} />
                <KeyValue label="Linked account" value={r.ownerUid ? 'Yes' : 'Not linked'} />
                {r.statusReason ? <KeyValue label="Reason" value={r.statusReason} /> : null}
                {r.syncStatus === 'conflict' ? (
                  <Banner
                    tone="warning"
                    title="Source conflict"
                    message="The source system reports a different status than the decision made here."
                  />
                ) : null}
              </Card>
              {contact.data ? (
                <Card>
                  <AppText variant="bodyStrong">Contact & arrival</AppText>
                  <KeyValue label="E-mail" value={contact.data.email} />
                  <KeyValue label="Phone" value={contact.data.phone} />
                  <KeyValue label="Arrival" value={contact.data.arrival.mode} />
                  <KeyValue
                    label="Expected"
                    value={contact.data.arrival.expectedAt ? formatDateTime(contact.data.arrival.expectedAt) : null}
                  />
                  <KeyValue label="Pickup" value={contact.data.arrival.pickupRequired ? 'Required' : 'No'} />
                  <KeyValue label="Accessibility" value={contact.data.accessibilityNeeds} />
                </Card>
              ) : null}
              {error ? <Banner tone="danger" title="Could not update" message={error} /> : null}
              {session.role === 'super_admin' ? (
                <>
                  <SectionHeader
                    title="Change status"
                    subtitle="Approval issues the QR pass; it never checks anyone in."
                  />
                  {allowedRegistrationTargets(r.status, 'super_admin', r.checkInStatus).map((to) => (
                    <Button
                      key={to}
                      label={`Mark ${REGISTRATION_STATUS_LABELS[to].toLowerCase()}`}
                      variant={
                        to === 'approved' ? 'primary' : to === 'rejected' || to === 'cancelled' ? 'danger' : 'secondary'
                      }
                      onPress={() => (NEEDS_REASON.includes(to) ? setTarget(to) : void change(to))}
                      loading={busy && target === null}
                    />
                  ))}
                  {r.status === 'approved' ? (
                    <Button
                      label={r.activeVolunteerId ? 'Change volunteer' : 'Assign volunteer'}
                      variant="secondary"
                      icon="person-add-outline"
                      onPress={() => router.push(`/(admin)/assign?registrationId=${r.id}` as Href)}
                    />
                  ) : null}
                  {r.checkInStatus === 'checked_in' ? (
                    <Button label="Reverse check-in" variant="danger" onPress={() => setReversing(true)} />
                  ) : null}
                </>
              ) : null}
              <ReasonDialog
                visible={target !== null}
                title={target ? `Mark ${REGISTRATION_STATUS_LABELS[target].toLowerCase()}?` : ''}
                message="The visitor is notified. The reason is stored in the registration history."
                confirmLabel="Confirm"
                destructive={target === 'rejected' || target === 'cancelled'}
                busy={busy}
                error={error}
                onCancel={() => setTarget(null)}
                onConfirm={(reason) => target && change(target, reason)}
              />
              <ReasonDialog
                visible={reversing}
                title="Reverse this check-in?"
                message="Use only to correct a mistaken check-in. The original record stays in history."
                confirmLabel="Reverse check-in"
                destructive
                busy={busy}
                error={error}
                onCancel={() => setReversing(false)}
                onConfirm={async (reason) => {
                  setBusy(true);
                  setError(null);
                  try {
                    await checkinRepository.reverse({ registrationId: r.id, reason });
                    setReversing(false);
                  } catch (e) {
                    setError(toUserMessage(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            </View>
          )
        }
      </ResourceView>
      <SectionHeader title="History" />
      <ResourceView resource={history} isEmpty={(h) => h.length === 0} empty={{ title: 'No history yet' }}>
        {(rows) =>
          rows.map((h) => (
            <AppText key={h.id} variant="caption">
              {h.at ? formatDateTime(h.at) : '—'} · {h.from ? `${REGISTRATION_STATUS_LABELS[h.from]} → ` : ''}
              {REGISTRATION_STATUS_LABELS[h.to]} ({h.actorRole}){h.reason ? ` — ${h.reason}` : ''}
            </AppText>
          ))
        }
      </ResourceView>
    </Screen>
  );
}
