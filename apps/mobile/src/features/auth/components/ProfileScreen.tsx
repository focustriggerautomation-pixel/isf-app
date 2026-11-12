import { CAPABILITY_LABELS, ROLE_LABELS, canHandleWhatsAppTakeovers, canPublishHelpdeskContent } from '@isf/shared';
import { useState } from 'react';
import { useRouter, type Href } from 'expo-router';
import { View } from 'react-native';
import {
  AppText,
  Badge,
  Button,
  Card,
  ChipGroup,
  KeyValue,
  ListRow,
  Screen,
  SyncStatusCard,
  confirmAction,
  resetGuides,
} from '@/components/ui';
import { useWriteQueue } from '@/lib/offline';
import { ROLE_GROUP, ROLE_TABS } from '@/navigation/roles';
import { EventLinks } from '@/features/schedule';
import { setAppearance, useAppearance, useTheme, type Appearance } from '@/theme';
import { useAuth, useSession } from '../hooks/useAuth';
import { EditProfileCard } from './EditProfileCard';

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');

/** Initials in a green circle, shown on the hero profile header. */
function Avatar({ name }: { name: string }) {
  const { colors, radii } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 64,
        height: 64,
        borderRadius: radii.pill,
        backgroundColor: colors.primary,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <AppText variant="title" style={{ color: colors.onPrimary }}>
        {initials(name)}
      </AppText>
    </View>
  );
}

const APPEARANCE_OPTIONS: readonly { value: Appearance; label: string }[] = [
  { value: 'sky', label: 'Follow the sky' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'Match phone' },
];

/** Follow the sky (the default: forest night after dusk), light, dark, or the phone's setting. */
function AppearanceCard() {
  const appearance = useAppearance();
  return (
    <Card testID="appearance-card">
      <AppText variant="bodyStrong">Appearance</AppText>
      <ChipGroup
        accessibilityLabel="Appearance"
        options={APPEARANCE_OPTIONS}
        selected={[appearance]}
        onToggle={setAppearance}
      />
    </Card>
  );
}

/** Shared profile tab for every role. */
export function ProfileScreen() {
  const session = useSession();
  const { signOut } = useAuth();
  const queue = useWriteQueue();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const { spacing } = useTheme();

  const onSignOut = async () => {
    const unsynced = queue.items.length;
    const message = unsynced
      ? `${unsynced} change(s) have not synced yet and will be discarded. Saved data on this device will be cleared.`
      : 'Saved schedule and task data on this device will be cleared.';
    if (!(await confirmAction('Sign out?', message, 'Sign out', unsynced > 0))) return;
    setBusy(true);
    try {
      await queue.clear();
      await signOut();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Profile" testID="profile-screen">
      <Card tone="hero">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.lg, marginBottom: spacing.sm }}>
          <Avatar name={session.displayName} />
          <View style={{ flex: 1, gap: spacing.xs }}>
            <AppText variant="title">{session.displayName}</AppText>
            <Badge label={ROLE_LABELS[session.role].toUpperCase()} tone="accent" />
          </View>
        </View>
        <KeyValue label="E-mail" value={session.email} />
        {session.phone ? <KeyValue label="Phone" value={session.phone} /> : null}
        {session.caps.length > 0 ? (
          <KeyValue label="Permissions" value={session.caps.map((c) => CAPABILITY_LABELS[c]).join(', ')} />
        ) : null}
      </Card>
      <SyncStatusCard />
      <ListRow
        title="Ask the AI help desk"
        subtitle="Instant answers about the event"
        icon="chatbubbles-outline"
        onPress={() => router.push(`/${ROLE_GROUP[session.role]}/ask` as Href)}
      />
      <ListRow
        title="Notifications"
        subtitle="Updates about your registration, tasks and requests"
        icon="notifications-outline"
        swatch="terracotta"
        onPress={() => router.push(`/${ROLE_GROUP[session.role]}/inbox` as Href)}
      />
      {session.role !== 'super_admin' && canPublishHelpdeskContent(session) ? (
        <ListRow
          title="AI Help Desk answers"
          subtitle="Approve and publish FAQs and answers"
          icon="create-outline"
          onPress={() => router.push(`/${ROLE_GROUP[session.role]}/helpdesk-content` as Href)}
        />
      ) : null}
      {session.role !== 'super_admin' && canPublishHelpdeskContent(session) ? (
        <ListRow
          title="Help Desk health"
          subtitle="Scan, recent failures and pack state"
          icon="pulse-outline"
          onPress={() => router.push(`/${ROLE_GROUP[session.role]}/helpdesk-health` as Href)}
        />
      ) : null}
      {canHandleWhatsAppTakeovers(session) ? (
        <ListRow
          title="WhatsApp conversations"
          subtitle="People who asked the help desk for a person"
          icon="logo-whatsapp"
          onPress={() => router.push(`/${ROLE_GROUP[session.role]}/whatsapp` as Href)}
        />
      ) : null}
      {session.role === 'desk' ? (
        <ListRow
          title="My shifts"
          subtitle="Check-in duties and attendance"
          icon="time-outline"
          swatch="forest"
          onPress={() => router.push('/(desk)/my-shifts' as Href)}
        />
      ) : null}
      <ListRow
        title="Privacy and your data"
        subtitle="WhatsApp updates, copies and deletion requests"
        icon="lock-closed-outline"
        onPress={() => router.push(`/${ROLE_GROUP[session.role]}/privacy` as Href)}
      />
      <ListRow
        title="Show app tips again"
        subtitle="Bring back the how-it-works card on your first screen"
        icon="bulb-outline"
        swatch="moss"
        onPress={async () => {
          await resetGuides();
          // Take the person to the screen with the tips (bug report 2.4).
          const first = ROLE_TABS[session.role][0];
          if (first) router.navigate(`/${ROLE_GROUP[session.role]}/(tabs)/${first.name}` as Href);
        }}
      />
      <ListRow
        title="Replay the welcome tour"
        subtitle="See the first-login walkthrough again"
        icon="sparkles-outline"
        swatch="gold"
        onPress={() => {
          // The walkthrough marks itself seen again on completion (markOnboardingSeen), so
          // there's no need to clear the flag first — doing so would leave it cleared if the
          // user backs out mid-replay, making the tour reappear unexpectedly on next launch.
          router.push('/onboarding' as Href);
        }}
      />
      <AppearanceCard />
      <EditProfileCard />
      <EventLinks />
      <Button label="Sign out" onPress={onSignOut} variant="secondary" icon="log-out-outline" loading={busy} />
    </Screen>
  );
}
