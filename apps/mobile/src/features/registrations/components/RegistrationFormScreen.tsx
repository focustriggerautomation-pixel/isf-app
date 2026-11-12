import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { REGISTRATION_CATEGORIES, REGISTRATION_CATEGORY_LABELS, type RegistrationCategory } from '@isf/shared';
import { AppText, Banner, Button, ChipGroup, LoadingState, Screen, TextField, Toggle } from '@/components/ui';
import { useSession } from '@/features/auth';
import { toUserMessage } from '@/lib/errors';
import { newOperationId } from '@/lib/ids';
import { useIsOnline } from '@/lib/offline';
import { parseIstInput, toIstInput } from '@/lib/time';
import { useTheme } from '@/theme';
import { useMyRegistration, useRegistrationContact } from '../hooks/useRegistrations';
import type { ContactModel, RegistrationModel } from '../models';
import { registrationsRepository } from '../repository';
import { CancelRegistration } from './CancelRegistration';

const MODES = ['train', 'bus', 'flight', 'car', 'other'] as const;
type Mode = (typeof MODES)[number];

/** Create or update the visitor's own registration (permitted fields only). */
export function RegistrationFormScreen() {
  const mine = useMyRegistration();
  const existing = mine.data ?? null;
  const contact = useRegistrationContact(existing?.id ?? null);
  if (mine.status === 'loading' || (existing && contact.data === undefined && contact.status === 'loading')) {
    return <LoadingState />;
  }
  return <RegistrationForm key={existing?.id ?? 'new'} existing={existing} contact={contact.data ?? null} />;
}

function RegistrationForm({ existing, contact }: { existing: RegistrationModel | null; contact: ContactModel | null }) {
  const session = useSession();
  const router = useRouter();
  const online = useIsOnline();
  const { spacing } = useTheme();

  const [fullName, setFullName] = useState(existing?.fullName ?? session.displayName);
  const [organisation, setOrganisation] = useState(existing?.organisation ?? '');
  const [category, setCategory] = useState<RegistrationCategory>(existing?.category ?? 'delegate');
  const [phone, setPhone] = useState(contact?.phone ?? session.phone ?? '');
  const [mode, setMode] = useState<Mode | null>(contact?.arrival.mode ?? null);
  // Date and time in two boxes, so they are never typed run together (bug report 2.1).
  const initialEta = contact?.arrival.expectedAt ? toIstInput(contact.arrival.expectedAt) : '';
  const [etaDate, setEtaDate] = useState(initialEta.slice(0, 10));
  const [etaTime, setEtaTime] = useState(initialEta.slice(11));
  const [pickup, setPickup] = useState(contact?.arrival.pickupRequired ?? false);
  const [accessibility, setAccessibility] = useState(contact?.accessibilityNeeds ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [operationId] = useState(newOperationId);

  const submit = async (finalSubmit: boolean) => {
    const nextErrors: Record<string, string> = {};
    if (!existing && fullName.trim().length < 2) nextErrors.fullName = 'Enter your full name';
    const hasEta = !!(etaDate.trim() || etaTime.trim());
    const expectedAt = hasEta ? parseIstInput(`${etaDate.trim()} ${etaTime.trim()}`) : null;
    if (hasEta && !expectedAt) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(etaDate.trim())) nextErrors.etaDate = 'Use YYYY-MM-DD, e.g. 2026-12-17';
      if (!/^\d{1,2}:\d{2}$/.test(etaTime.trim())) nextErrors.etaTime = 'Use HH:MM (24h), e.g. 16:30';
      if (!nextErrors.etaDate && !nextErrors.etaTime) nextErrors.etaDate = 'That date or time does not exist';
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    const arrival = { mode, expectedAt, pickupRequired: pickup, pickupPoint: null, notes: null };
    setBusy(true);
    try {
      if (existing) {
        await registrationsRepository.updateMine({
          registrationId: existing.id,
          organisation: organisation || null,
          phone: phone || null,
          arrival,
          accessibilityNeeds: accessibility || null,
          submit: finalSubmit && existing.status === 'draft' ? true : undefined,
        });
      } else {
        await registrationsRepository.create({
          operationId,
          fullName: fullName.trim(),
          organisation: organisation || null,
          category,
          phone: phone || null,
          arrival,
          accessibilityNeeds: accessibility || null,
          submit: finalSubmit,
        });
      }
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title={existing ? 'Your registration' : 'Register for the event'} showBack>
      {!online ? (
        <Banner
          tone="warning"
          title="You are offline"
          message="Registration needs a connection so we never create duplicates."
        />
      ) : null}
      {errors._form ? <Banner tone="danger" title="Could not save" message={errors._form} /> : null}
      <TextField
        label="Full name"
        value={fullName}
        onChangeText={setFullName}
        editable={!existing}
        hint={existing ? 'Contact the helpdesk to correct your name.' : undefined}
        error={errors.fullName}
        required
      />
      <TextField label="Organisation / institution" value={organisation} onChangeText={setOrganisation} />
      <AppText variant="label">Category</AppText>
      <ChipGroup
        options={REGISTRATION_CATEGORIES.map((c) => ({ value: c, label: REGISTRATION_CATEGORY_LABELS[c] }))}
        selected={[category]}
        onToggle={(c) => !existing && setCategory(c)}
        accessibilityLabel="Registration category"
      />
      <TextField label="Phone" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
      <AppText variant="label">How are you arriving?</AppText>
      <ChipGroup
        options={MODES.map((m) => ({ value: m, label: m[0]!.toUpperCase() + m.slice(1) }))}
        selected={mode ? [mode] : []}
        onToggle={(m) => setMode(mode === m ? null : m)}
        accessibilityLabel="Arrival mode"
      />
      <View style={{ flexDirection: 'row', gap: spacing.md }}>
        <View style={{ flex: 3 }}>
          <TextField
            label="Arrival date"
            value={etaDate}
            onChangeText={setEtaDate}
            placeholder="2026-12-17"
            error={errors.etaDate}
            hint="YYYY-MM-DD"
            keyboardType="numbers-and-punctuation"
            maxLength={10}
          />
        </View>
        <View style={{ flex: 2 }}>
          <TextField
            label="Time (IST)"
            value={etaTime}
            onChangeText={setEtaTime}
            placeholder="16:30"
            error={errors.etaTime}
            hint="24-hour"
            keyboardType="numbers-and-punctuation"
            maxLength={5}
          />
        </View>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <AppText style={{ flex: 1 }}>I need a pickup on arrival</AppText>
        <Toggle accessibilityLabel="I need a pickup on arrival" value={pickup} onValueChange={setPickup} />
      </View>
      <TextField label="Accessibility needs" value={accessibility} onChangeText={setAccessibility} multiline />
      {!existing || existing.status === 'draft' ? (
        <>
          <Button label="Submit registration" onPress={() => submit(true)} loading={busy} disabled={!online} />
          <Button label="Save as draft" variant="secondary" onPress={() => submit(false)} disabled={busy || !online} />
        </>
      ) : (
        <Button label="Save changes" onPress={() => submit(false)} loading={busy} disabled={!online} />
      )}
      {existing ? <CancelRegistration registration={existing} /> : null}
    </Screen>
  );
}
