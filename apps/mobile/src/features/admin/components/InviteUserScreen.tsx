import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';
import {
  CAPABILITIES,
  CAPABILITY_LABELS,
  CAPABILITY_ROLES,
  inviteUserInput,
  ROLE_LABELS,
  ROLES,
  TEAMS,
  type Capability,
  type Role,
  type TeamId,
} from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, Screen, TextField } from '@/components/ui';
import { toUserMessage } from '@/lib/errors';
import { useZodForm } from '@/lib/forms';
import { adminRepository } from '../repository';

const TEAM_ROLES: readonly Role[] = ['volunteer', 'desk'];

/**
 * Create an account with a role (§10.2). No password is set here: the person
 * signs in through "Forgot password" with the e-mail address, so credentials
 * never pass through the admin.
 */
export function InviteUserScreen() {
  const router = useRouter();
  const form = useZodForm(inviteUserInput, {
    email: '',
    displayName: '',
    role: 'volunteer',
    caps: [],
    teamIds: [],
  });
  const { values, errors, setField } = form;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ uid: string; created: boolean } | null>(null);
  const role = values.role as Role;
  const caps = (values.caps ?? []) as Capability[];
  const teamIds = (values.teamIds ?? []) as TeamId[];
  const allowedCaps = CAPABILITIES.filter((c) => CAPABILITY_ROLES[c].includes(role));

  const submit = async () => {
    const input = form.validate();
    if (!input) return;
    setBusy(true);
    try {
      setDone(await adminRepository.invite(input));
    } catch (e) {
      form.setFormError(toUserMessage(e));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <Screen title="Invite a person" showBack>
        <Banner
          tone="success"
          title={done.created ? 'Account created' : 'Existing account updated'}
          message={
            done.created
              ? `Ask ${values.email} to open the app and use "Forgot password" to set a password.`
              : 'The person already had an account; their role was changed and audited.'
          }
        />
        <Button label="Open their profile" onPress={() => router.replace(`/(admin)/user/${done.uid}` as Href)} />
        <Button
          label="Invite someone else"
          variant="secondary"
          onPress={() => {
            form.reset();
            setDone(null);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title="Invite a person" subtitle="Creates the account with its role" showBack>
      {errors._form ? <Banner tone="danger" title="Could not invite" message={errors._form} /> : null}
      <TextField
        label="Full name"
        value={values.displayName}
        onChangeText={(v) => setField('displayName', v)}
        error={errors.displayName}
        required
      />
      <TextField
        label="E-mail"
        value={values.email}
        onChangeText={(v) => setField('email', v)}
        error={errors.email}
        autoCapitalize="none"
        keyboardType="email-address"
        required
      />
      <AppText variant="label">Role</AppText>
      <ChipGroup
        options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
        selected={[role]}
        onToggle={(r) => {
          setField('role', r);
          setField(
            'caps',
            caps.filter((c) => CAPABILITY_ROLES[c].includes(r)),
          );
          if (!TEAM_ROLES.includes(r)) setField('teamIds', []);
        }}
        accessibilityLabel="Role"
      />
      {allowedCaps.length ? (
        <ChipGroup
          options={allowedCaps.map((c) => ({ value: c, label: CAPABILITY_LABELS[c] }))}
          selected={caps}
          onToggle={(c) => setField('caps', caps.includes(c) ? caps.filter((x) => x !== c) : [...caps, c])}
          accessibilityLabel="Extra permissions"
        />
      ) : null}
      {errors.caps ? <AppText tone="danger">{errors.caps}</AppText> : null}
      {TEAM_ROLES.includes(role) ? (
        <>
          <AppText variant="label">Teams</AppText>
          <ChipGroup
            options={TEAMS.map((t) => ({ value: t.id, label: t.name }))}
            selected={teamIds}
            onToggle={(t) =>
              setField('teamIds', teamIds.includes(t) ? teamIds.filter((x) => x !== t) : [...teamIds, t])
            }
            accessibilityLabel="Teams"
          />
        </>
      ) : (
        <AppText variant="caption" tone="muted">
          Leads and faculty coordinators are assigned to teams under More → Teams after the account exists.
        </AppText>
      )}
      <Button label="Create account" icon="person-add-outline" onPress={submit} loading={busy} testID="invite-submit" />
    </Screen>
  );
}
