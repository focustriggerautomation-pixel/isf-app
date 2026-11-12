import { useState } from 'react';
import { Linking, View } from 'react-native';
import { ROLE_LABELS, TEAMS, type AssistanceKind, type Role } from '@isf/shared';
import { Initials, SheetSection } from '@/components/home';
import { RoleHome } from '@/components/sky';
import { AppText, Button, ResourceView } from '@/components/ui';
import { PressableScale } from '@/components/ui/motion';
import { NotificationBell } from '@/features/announcements';
import { AssistanceList, RequestHelpCard } from '@/features/assistance';
import { useSession } from '@/features/auth';
import { RoleGuide } from '@/navigation/roleGuides';
import { useTheme, type SwatchName } from '@/theme';
import { useMyTeams, useTeamMembers } from '../hooks/useTeams';
import { TeamSummaryCard } from './TeamSummaryCard';

/** Members shown before "All n" (canvas shows the first three). */
const FIRST_MEMBERS = 4;
const AVATAR: readonly SwatchName[] = ['forest', 'gold', 'terracotta'];

function Members({ teamId }: { teamId: string }) {
  const { colors, spacing } = useTheme();
  const members = useTeamMembers(teamId);
  const [all, setAll] = useState(false);
  return (
    <ResourceView resource={members} isEmpty={(m) => m.length === 0} empty={{ title: 'No members yet' }}>
      {(list) => (
        <SheetSection
          title="Members"
          right={
            list.length > FIRST_MEMBERS ? (
              <PressableScale
                accessibilityRole="button"
                onPress={() => setAll((v) => !v)}
                style={{ minHeight: 44, justifyContent: 'center' }}
              >
                <AppText variant="label" style={{ color: colors.primary }}>
                  {all ? 'Fewer' : `All ${list.length}`}
                </AppText>
              </PressableScale>
            ) : undefined
          }
        >
          {(all ? list : list.slice(0, FIRST_MEMBERS)).map((m, i, shown) => {
            const well = colors.swatches[AVATAR[i % AVATAR.length]!];
            const call = m.contactPhone ? () => void Linking.openURL(`tel:${m.contactPhone}`) : undefined;
            return (
              // With a phone number the whole row places the call: no separate button.
              <PressableScale
                key={m.uid}
                accessibilityRole={call ? 'button' : 'text'}
                accessibilityLabel={`${m.displayName}, ${ROLE_LABELS[m.role as Role] ?? m.role}`}
                accessibilityHint={call ? `Calls ${m.displayName}` : undefined}
                disabled={!call}
                onPress={call}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  minHeight: 56,
                  paddingVertical: spacing.sm,
                  borderBottomWidth: i === shown.length - 1 ? 0 : 1,
                  borderColor: colors.border,
                }}
              >
                <Initials name={m.displayName} bg={well.tint} fg={well.ink} size={34} />
                <View style={{ flex: 1 }}>
                  <AppText variant="label">{m.displayName}</AppText>
                  <AppText variant="caption" tone="muted">
                    {ROLE_LABELS[m.role as Role] ?? m.role}
                  </AppText>
                </View>
                {call ? (
                  <AppText variant="label" style={{ color: colors.primary, fontSize: 13 }}>
                    Tap to call
                  </AppText>
                ) : null}
              </PressableScale>
            );
          })}
        </SheetSection>
      )}
    </ResourceView>
  );
}

/**
 * Team Lead home (canvas "Home: team lead (My team)"): the team woven to scale, its people one tap
 * from a call, open requests, and two actions to ask for staff or report an incident (§3.5).
 */
export function LeadTeamScreen() {
  const { scope } = useSession();
  const { spacing } = useTheme();
  const teams = useMyTeams('lead');
  const [raising, setRaising] = useState<AssistanceKind | null>(null);
  const names = scope.leadTeamIds.map((id) => TEAMS.find((t) => t.id === id)?.name ?? id);
  return (
    <RoleHome
      variant="compact"
      seed="lead-home"
      eyebrow={names.length ? `Team lead · ${names.join(', ')}` : 'Team lead'}
      title="My team"
      subtitle="Your team, its people and open requests"
      headerRight={<NotificationBell />}
      onRefresh={teams.refresh}
    >
      <RoleGuide role="lead" />
      <ResourceView
        resource={teams}
        isEmpty={(t) => t.length === 0}
        empty={{ icon: 'people-outline', title: 'No team assigned yet', message: 'Super Admin assigns team leads.' }}
      >
        {(list) =>
          list.map((team) => (
            <View key={team.id} style={{ gap: spacing.md }}>
              <TeamSummaryCard team={team} />
              <Members teamId={team.id} />
              <SheetSection title="Open team requests">
                <AssistanceList scope="team" teamId={team.id} openOnly />
              </SheetSection>
            </View>
          ))
        }
      </ResourceView>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button
          label="Request staff"
          variant="secondary"
          onPress={() => setRaising((k) => (k === 'staffing' ? null : 'staffing'))}
          style={{ flex: 1, paddingHorizontal: spacing.sm }}
        />
        <Button
          label="Report an incident"
          variant="danger"
          onPress={() => setRaising((k) => (k === 'incident' ? null : 'incident'))}
          style={{ flex: 1, paddingHorizontal: spacing.sm }}
        />
      </View>
      {raising ? <RequestHelpCard key={raising} kinds={['staffing', 'incident']} initialKind={raising} /> : null}
    </RoleHome>
  );
}
