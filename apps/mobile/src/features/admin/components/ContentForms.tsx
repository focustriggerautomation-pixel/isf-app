import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  ANNOUNCEMENT_PRIORITIES,
  announcementDraftInput,
  eventInfoInput,
  faqInput,
  HELPDESK_AUDIENCES,
  HELPDESK_ITEM_KINDS,
  HELPDESK_TEMPLATE_KEYS,
  helpdeskItemInput,
  LOOKUP_KINDS,
  REGISTRATION_CATEGORIES,
  REGISTRATION_CATEGORY_LABELS,
  ROLE_LABELS,
  ROLES,
  SESSION_KIND_LABELS,
  SESSION_KINDS,
  sessionDraftInput,
  venueInput,
  type AnnouncementPriority,
  type HelpdeskAudience,
  type HelpdeskItemKind,
  type LookupKind,
  type RegistrationCategory,
  type Role,
  type SessionKind,
} from '@isf/shared';
import { AppText, Button, ChipGroup, FormScreen, LoadingState, TextField, Toggle } from '@/components/ui';
import { useSession } from '@/features/auth';
import { useEventInfo, type EventInfoModel } from '@/features/schedule';
import { toUserMessage } from '@/lib/errors';
import { fieldErrors, type FieldMessages } from '@/lib/forms';
import { parseIstInput, toIstInput } from '@/lib/time';
import { useTheme } from '@/theme';
import { contentRepository as repo } from '../contentRepository';
import {
  useAdminAnnouncements,
  useAdminFaqs,
  useAdminHelpdeskItems,
  useAdminSessions,
  useAdminVenues,
  useAnnouncementDrafts,
  useSessionDrafts,
} from '../hooks/useContent';
import type { AdminFaqModel, AdminHelpdeskItemModel, AdminVenueModel, HelpdeskFieldsModel } from '../models';

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <AppText style={{ flex: 1 }}>{label}</AppText>
      <Toggle accessibilityLabel={label} value={value} onValueChange={onChange} />
    </View>
  );
}

// ------------------------------------------------------------------ sessions

interface SessionValues {
  title: string;
  description: string;
  start: string;
  end: string;
  timeConfirmed: boolean;
  venueId: string | null;
  track: string;
  isTentative: boolean;
  kind: SessionKind | null;
  audienceCategories: RegistrationCategory[];
}

/** Create or edit a session draft; editing a published session drafts under the same ID. */
export function SessionFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const drafts = useSessionDrafts();
  const sessions = useAdminSessions();
  const venues = useAdminVenues();
  if (id && (drafts.data === undefined || sessions.data === undefined)) return <LoadingState />;
  const source = id ? (drafts.data?.find((d) => d.id === id) ?? sessions.data?.find((s) => s.id === id)) : undefined;
  const initial: SessionValues = source
    ? {
        title: source.title,
        description: source.description,
        start: toIstInput(source.startAt),
        end: toIstInput(source.endAt),
        timeConfirmed: source.timeConfirmed,
        venueId: source.venueId,
        track: source.track ?? '',
        isTentative: source.isTentative,
        kind: source.kind,
        audienceCategories: source.audienceCategories,
      }
    : {
        title: '',
        description: '',
        start: '2026-12-18 10:00',
        end: '2026-12-18 11:00',
        timeConfirmed: false,
        venueId: null,
        track: '',
        isTentative: true,
        kind: null,
        audienceCategories: [],
      };
  return <SessionForm key={id ?? 'new'} id={id ?? null} initial={initial} venues={venues.data ?? []} />;
}

function SessionForm({
  id,
  initial,
  venues,
}: {
  id: string | null;
  initial: SessionValues;
  venues: AdminVenueModel[];
}) {
  const router = useRouter();
  const { uid } = useSession();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof SessionValues>(k: K, value: SessionValues[K]) => setV((s) => ({ ...s, [k]: value }));

  const save = async (publish: boolean) => {
    const startAt = parseIstInput(v.start);
    const endAt = parseIstInput(v.end);
    if (!startAt || !endAt) {
      setErrors({
        start: !startAt ? 'Use YYYY-MM-DD HH:MM' : undefined,
        end: !endAt ? 'Use YYYY-MM-DD HH:MM' : undefined,
      });
      return;
    }
    const parsed = sessionDraftInput.safeParse({ ...v, startAt, endAt, track: v.track || null });
    if (!parsed.success) {
      const e = fieldErrors(parsed.error);
      setErrors({ ...e, start: e.startAt, end: e.endAt });
      return;
    }
    setBusy(true);
    try {
      const draftId = id ?? repo.newId('sessionDrafts');
      await repo.saveSessionDraft(draftId, parsed.data, uid);
      if (publish) await repo.publishSession(draftId);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit session' : 'New session'} error={errors._form}>
      <TextField label="Title" value={v.title} onChangeText={(t) => set('title', t)} error={errors.title} required />
      <TextField label="Description" value={v.description} onChangeText={(t) => set('description', t)} multiline />
      <TextField
        label="Starts (IST)"
        value={v.start}
        onChangeText={(t) => set('start', t)}
        placeholder="2026-12-18 10:00"
        error={errors.start}
        hint="Event days: 17–20 December 2026"
      />
      <TextField label="Ends (IST)" value={v.end} onChangeText={(t) => set('end', t)} error={errors.end} />
      <TextField label="Track (optional)" value={v.track} onChangeText={(t) => set('track', t)} />
      <AppText variant="label">Venue</AppText>
      <ChipGroup
        options={[
          { value: '', label: 'To be announced' },
          ...venues.filter((x) => x.published).map((x) => ({ value: x.id, label: x.name })),
        ]}
        selected={[v.venueId ?? '']}
        onToggle={(x) => set('venueId', x || null)}
        accessibilityLabel="Venue"
      />
      <AppText variant="label">Kind</AppText>
      <ChipGroup
        options={[
          { value: '', label: 'Not set' },
          ...SESSION_KINDS.map((k) => ({ value: k, label: SESSION_KIND_LABELS[k] })),
        ]}
        selected={[v.kind ?? '']}
        onToggle={(k) => set('kind', (k || null) as SessionKind | null)}
        accessibilityLabel="Kind"
      />
      <AppText variant="label">Recommended for</AppText>
      <ChipGroup
        options={REGISTRATION_CATEGORIES.map((c) => ({ value: c, label: REGISTRATION_CATEGORY_LABELS[c] }))}
        selected={v.audienceCategories}
        onToggle={(c) =>
          set(
            'audienceCategories',
            v.audienceCategories.includes(c)
              ? v.audienceCategories.filter((x) => x !== c)
              : [...v.audienceCategories, c],
          )
        }
        accessibilityLabel="Recommended for"
      />
      <AppText variant="caption" tone="muted">
        Recommended sessions are highlighted for those groups. Everyone still sees every session.
      </AppText>
      <ToggleRow label="Time confirmed" value={v.timeConfirmed} onChange={(x) => set('timeConfirmed', x)} />
      <ToggleRow label="Label as tentative" value={v.isTentative} onChange={(x) => set('isTentative', x)} />
      <AppText variant="caption" tone="muted">
        Only publish verified speakers, times and venues; anything unconfirmed stays labelled tentative (§15.3).
      </AppText>
      <Button label="Save draft" variant="secondary" onPress={() => save(false)} loading={busy} />
      <Button label="Save and publish" onPress={() => save(true)} loading={busy} testID="session-publish" />
    </FormScreen>
  );
}

// ------------------------------------------------------------- announcements

interface AnnouncementValues {
  title: string;
  body: string;
  audienceRoles: Role[];
  priority: AnnouncementPriority;
}

export function AnnouncementFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const drafts = useAnnouncementDrafts();
  const published = useAdminAnnouncements();
  if (id && (drafts.data === undefined || published.data === undefined)) return <LoadingState />;
  const source = id ? (drafts.data?.find((d) => d.id === id) ?? published.data?.find((a) => a.id === id)) : undefined;
  return (
    <AnnouncementForm
      key={id ?? 'new'}
      id={id ?? null}
      initial={
        source
          ? { title: source.title, body: source.body, audienceRoles: source.audienceRoles, priority: source.priority }
          : { title: '', body: '', audienceRoles: [...ROLES], priority: 'normal' }
      }
    />
  );
}

function AnnouncementForm({ id, initial }: { id: string | null; initial: AnnouncementValues }) {
  const router = useRouter();
  const { uid } = useSession();
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);

  const save = async (publish: boolean) => {
    const parsed = announcementDraftInput.safeParse(v);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      const draftId = id ?? repo.newId('announcementDrafts');
      await repo.saveAnnouncementDraft(draftId, parsed.data, uid);
      if (publish) await repo.publishAnnouncement(draftId);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit announcement' : 'New announcement'} error={errors._form}>
      <TextField
        label="Title"
        value={v.title}
        onChangeText={(t) => setV({ ...v, title: t })}
        error={errors.title}
        required
      />
      <TextField
        label="Message"
        value={v.body}
        onChangeText={(t) => setV({ ...v, body: t })}
        error={errors.body}
        multiline
        required
      />
      <AppText variant="label">Audience</AppText>
      <ChipGroup
        options={ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
        selected={v.audienceRoles}
        onToggle={(r) =>
          setV({
            ...v,
            audienceRoles: v.audienceRoles.includes(r)
              ? v.audienceRoles.filter((x) => x !== r)
              : [...v.audienceRoles, r],
          })
        }
        accessibilityLabel="Audience"
      />
      {errors.audienceRoles ? <AppText tone="danger">{errors.audienceRoles}</AppText> : null}
      <AppText variant="label">Priority</AppText>
      <ChipGroup
        options={ANNOUNCEMENT_PRIORITIES.map((p) => ({
          value: p,
          label: p === 'important' ? 'Important (push)' : 'Normal',
        }))}
        selected={[v.priority]}
        onToggle={(p) => setV({ ...v, priority: p })}
        accessibilityLabel="Priority"
      />
      <AppText variant="caption" tone="muted">
        Push notifications only say that there is a new announcement; the text is read in the app.
      </AppText>
      <Button label="Save draft" variant="secondary" onPress={() => save(false)} loading={busy} />
      <Button label="Save and publish" onPress={() => save(true)} loading={busy} />
    </FormScreen>
  );
}

// -------------------------------------------------------------------- venues

export function VenueFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const venues = useAdminVenues();
  if (id && venues.data === undefined) return <LoadingState />;
  return <VenueForm key={id ?? 'new'} id={id ?? null} existing={venues.data?.find((x) => x.id === id) ?? null} />;
}

function VenueForm({ id, existing }: { id: string | null; existing: AdminVenueModel | null }) {
  const router = useRouter();
  const [v, setV] = useState({
    name: existing?.name ?? '',
    building: existing?.building ?? '',
    room: existing?.room ?? '',
    address: existing?.address ?? '',
    accessibilityNotes: existing?.accessibilityNotes ?? '',
    isConfirmed: existing?.isConfirmed ?? false,
    published: existing?.published ?? false,
  });
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const parsed = venueInput.safeParse(v);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.saveVenue(id ?? repo.newVenueId(), parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit venue' : 'New venue'} error={errors._form}>
      <TextField
        label="Name"
        value={v.name}
        onChangeText={(t) => setV({ ...v, name: t })}
        error={errors.name}
        required
      />
      <TextField label="Building" value={v.building} onChangeText={(t) => setV({ ...v, building: t })} />
      <TextField label="Room" value={v.room} onChangeText={(t) => setV({ ...v, room: t })} />
      <TextField label="Address" value={v.address} onChangeText={(t) => setV({ ...v, address: t })} multiline />
      <TextField
        label="Accessibility notes"
        value={v.accessibilityNotes}
        onChangeText={(t) => setV({ ...v, accessibilityNotes: t })}
        multiline
      />
      <ToggleRow
        label="Details verified (confirmed)"
        value={v.isConfirmed}
        onChange={(x) => setV({ ...v, isConfirmed: x })}
      />
      <ToggleRow label="Visible in the app" value={v.published} onChange={(x) => setV({ ...v, published: x })} />
      <Button label="Save venue" onPress={save} loading={busy} />
    </FormScreen>
  );
}

// ------------------------------------------------------- AI Help Desk fields

const AUDIENCE_LABELS: Record<HelpdeskAudience, string> = {
  public: 'Everyone (public)',
  attendee: 'Attendees',
  volunteer: 'Volunteers',
  staff: 'Staff',
  jury: 'Jury',
  speaker: 'Speakers and mentors',
};

interface HelpdeskValues {
  audience: HelpdeskAudience[];
  category: string;
  variants: string;
  timeSensitive: boolean;
  validUntil: string;
  ownerRole: string;
  sourceRef: string;
}

const helpdeskValues = (f: HelpdeskFieldsModel | null): HelpdeskValues => ({
  audience: f?.audience ?? ['public'],
  category: f?.category == null ? '' : String(f.category),
  variants: (f?.questionVariants ?? []).join('\n'),
  timeSensitive: f?.timeSensitive ?? false,
  validUntil: f?.validUntil ? toIstInput(f.validUntil) : '',
  ownerRole: f?.ownerRole ?? '',
  sourceRef: f?.sourceRef ?? '',
});

/** Form values in the shared schema's shape; `null` when "valid until" is not a valid IST time. */
function helpdeskFields(v: HelpdeskValues) {
  const validUntil = v.validUntil.trim() ? parseIstInput(v.validUntil) : null;
  if (v.validUntil.trim() && !validUntil) return null;
  return {
    audience: v.audience,
    category: v.category.trim() ? Number(v.category) : null,
    questionVariants: v.variants
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean),
    timeSensitive: v.timeSensitive,
    validUntil,
    ownerRole: v.ownerRole.trim() || null,
    sourceRef: v.sourceRef.trim() || null,
  };
}

function HelpdeskFieldsEditor({
  v,
  onChange,
  errors,
  variantsLabel = 'Other ways people ask this (one per line)',
}: {
  v: HelpdeskValues;
  onChange: (v: HelpdeskValues) => void;
  errors: FieldMessages;
  variantsLabel?: string;
}) {
  const toggleAudience = (a: HelpdeskAudience) =>
    onChange({ ...v, audience: v.audience.includes(a) ? v.audience.filter((x) => x !== a) : [...v.audience, a] });
  return (
    <>
      <AppText variant="label">AI Help Desk</AppText>
      <AppText variant="caption" tone="muted">
        Who may receive this answer
      </AppText>
      <ChipGroup
        options={HELPDESK_AUDIENCES.map((a) => ({ value: a, label: AUDIENCE_LABELS[a] }))}
        selected={v.audience}
        onToggle={toggleAudience}
        accessibilityLabel="Audience"
      />
      {errors.audience ? <AppText tone="danger">{errors.audience}</AppText> : null}
      <TextField
        label={variantsLabel}
        value={v.variants}
        onChangeText={(t) => onChange({ ...v, variants: t })}
        error={errors.questionVariants}
        multiline
      />
      <TextField
        label="Category number"
        value={v.category}
        onChangeText={(t) => onChange({ ...v, category: t })}
        error={errors.category}
        keyboardType="number-pad"
        hint="Optional, 0–99"
      />
      <ToggleRow
        label="Time-sensitive (needs a valid-until time)"
        value={v.timeSensitive}
        onChange={(x) => onChange({ ...v, timeSensitive: x })}
      />
      <TextField
        label="Valid until (IST)"
        value={v.validUntil}
        onChangeText={(t) => onChange({ ...v, validUntil: t })}
        error={errors.validUntil}
        hint="YYYY-MM-DD HH:MM"
      />
      <TextField
        label="Content owner"
        value={v.ownerRole}
        onChangeText={(t) => onChange({ ...v, ownerRole: t })}
        error={errors.ownerRole}
        hint="A role or team, never a person's name"
      />
      <TextField
        label="Source reference"
        value={v.sourceRef}
        onChangeText={(t) => onChange({ ...v, sourceRef: t })}
        error={errors.sourceRef}
        hint="Where the fact comes from"
      />
    </>
  );
}

// ---------------------------------------------------------------------- FAQs

export function FaqFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const faqs = useAdminFaqs();
  if (id && faqs.data === undefined) return <LoadingState />;
  return (
    <FaqForm
      key={id ?? 'new'}
      id={id ?? null}
      existing={faqs.data?.find((f) => f.id === id) ?? null}
      nextOrder={(faqs.data?.length ?? 0) + 1}
    />
  );
}

function FaqForm({
  id,
  existing,
  nextOrder,
}: {
  id: string | null;
  existing: AdminFaqModel | null;
  nextOrder: number;
}) {
  const router = useRouter();
  const [v, setV] = useState({
    question: existing?.question ?? '',
    answer: existing?.answer ?? '',
    order: String(existing?.order ?? nextOrder),
    published: existing?.published ?? false,
  });
  const [hd, setHd] = useState(helpdeskValues(existing));
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const fields = helpdeskFields(hd);
    if (!fields) return setErrors({ validUntil: 'Use YYYY-MM-DD HH:MM (IST)' });
    const parsed = faqInput.safeParse({ ...v, order: Number(v.order), ...fields });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.saveFaq(id ?? repo.newFaqId(), parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit FAQ' : 'New FAQ'} error={errors._form}>
      <TextField
        label="Question"
        value={v.question}
        onChangeText={(t) => setV({ ...v, question: t })}
        error={errors.question}
        required
      />
      <TextField
        label="Answer"
        value={v.answer}
        onChangeText={(t) => setV({ ...v, answer: t })}
        error={errors.answer}
        multiline
        required
      />
      <TextField
        label="Order"
        value={v.order}
        onChangeText={(t) => setV({ ...v, order: t })}
        error={errors.order}
        keyboardType="number-pad"
      />
      <ToggleRow label="Visible in the app" value={v.published} onChange={(x) => setV({ ...v, published: x })} />
      <HelpdeskFieldsEditor v={hd} onChange={setHd} errors={errors} />
      <Button label="Save FAQ" onPress={save} loading={busy} />
    </FormScreen>
  );
}

// ---------------------------------------------------------------- event info

export function EventInfoFormScreen() {
  const info = useEventInfo();
  if (!info.data) return <LoadingState />;
  return <EventInfoForm initial={info.data} />;
}

type Contact = { label: string; phone: string; email: string; hours: string };

function EventInfoForm({ initial }: { initial: EventInfoModel }) {
  const router = useRouter();
  const { spacing } = useTheme();
  const [summary, setSummary] = useState(initial.summary);
  const [travelInfo, setTravelInfo] = useState(initial.travelInfo ?? '');
  const [accommodationInfo, setAccommodationInfo] = useState(initial.accommodationInfo ?? '');
  const [contacts, setContacts] = useState<Contact[]>(
    initial.helpdeskContacts.map((c) => ({
      label: c.label,
      phone: c.phone ?? '',
      email: c.email ?? '',
      hours: c.hours ?? '',
    })),
  );
  const [safetyRoute, setSafetyRoute] = useState(initial.safetyRoute ?? '');
  const [emergencyGuidance, setEmergencyGuidance] = useState(initial.emergencyGuidance ?? '');
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);
  const setContact = (i: number, patch: Partial<Contact>) =>
    setContacts((cs) => cs.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  const save = async () => {
    const parsed = eventInfoInput.safeParse({
      summary,
      travelInfo,
      accommodationInfo,
      helpdeskContacts: contacts,
      safetyRoute,
      emergencyGuidance,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.saveEventInfo(parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title="Event information" error={errors._form}>
      <AppText variant="caption" tone="muted">
        Name, organiser, host and dates come from the specification and cannot be changed here. Publish travel and
        accommodation details only once they are confirmed.
      </AppText>
      <TextField label="Summary" value={summary} onChangeText={setSummary} multiline />
      <TextField
        label="Travel information"
        value={travelInfo}
        onChangeText={setTravelInfo}
        multiline
        hint="Leave empty to hide"
      />
      <TextField
        label="Accommodation information"
        value={accommodationInfo}
        onChangeText={setAccommodationInfo}
        multiline
        hint="Leave empty to hide"
      />
      <AppText variant="label">Helpdesk contacts</AppText>
      {errors.helpdeskContacts ? <AppText tone="danger">{errors.helpdeskContacts}</AppText> : null}
      {contacts.map((c, i) => (
        <View key={i} style={{ gap: spacing.xs }}>
          <TextField
            label={`Contact ${i + 1} label`}
            value={c.label}
            onChangeText={(t) => setContact(i, { label: t })}
          />
          <TextField
            label="Phone"
            value={c.phone}
            onChangeText={(t) => setContact(i, { phone: t })}
            keyboardType="phone-pad"
          />
          <TextField
            label="E-mail"
            value={c.email}
            onChangeText={(t) => setContact(i, { email: t })}
            autoCapitalize="none"
          />
          <TextField
            label="Hours"
            value={c.hours}
            onChangeText={(t) => setContact(i, { hours: t })}
            hint="As published, e.g. 9:00–18:00 IST"
          />
          <Button
            label="Remove contact"
            variant="ghost"
            onPress={() => setContacts((cs) => cs.filter((_, j) => j !== i))}
          />
        </View>
      ))}
      <Button
        label="Add contact"
        variant="secondary"
        icon="add-outline"
        onPress={() => setContacts((cs) => [...cs, { label: 'Helpdesk', phone: '', email: '', hours: '' }])}
      />
      <AppText variant="label">AI Help Desk safety information</AppText>
      <AppText variant="caption" tone="muted">
        Shown first whenever someone reports an emergency. Write only what organisers have confirmed.
      </AppText>
      <TextField
        label="Urgent-safety route"
        value={safetyRoute}
        onChangeText={setSafetyRoute}
        multiline
        error={errors.safetyRoute}
      />
      <TextField
        label="Emergency guidance"
        value={emergencyGuidance}
        onChangeText={setEmergencyGuidance}
        multiline
        error={errors.emergencyGuidance}
      />
      <Button label="Save event information" onPress={save} loading={busy} />
    </FormScreen>
  );
}

// ------------------------------------------------------- AI Help Desk items

const KIND_LABELS: Record<HelpdeskItemKind, string> = {
  answer: 'Answer',
  quick_prompt: 'Quick prompt',
  synonyms: 'Synonyms',
  template: 'Wording template',
};

const KIND_HINTS: Record<HelpdeskItemKind, string> = {
  answer: 'A predefined answer. With a lookup, it is a template filled only from the person’s own record.',
  quick_prompt: 'A suggested question shown as a button.',
  synonyms: 'Phrases that mean the same as the intent, one per line.',
  template: 'Fixed wording the Help Desk uses, such as the greeting or the refusal message.',
};

export function HelpdeskItemFormScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const items = useAdminHelpdeskItems();
  if (id && items.data === undefined) return <LoadingState />;
  return <HelpdeskItemForm key={id ?? 'new'} id={id ?? null} existing={items.data?.find((i) => i.id === id) ?? null} />;
}

function HelpdeskItemForm({ id, existing }: { id: string | null; existing: AdminHelpdeskItemModel | null }) {
  const router = useRouter();
  const [kind, setKind] = useState<HelpdeskItemKind>(existing?.kind ?? 'answer');
  const [intent, setIntent] = useState(existing?.intent ?? '');
  const [text, setText] = useState(existing?.text ?? '');
  const [lookup, setLookup] = useState<LookupKind | null>(existing?.requiresLookup ?? null);
  const [published, setPublished] = useState(existing?.status === 'published');
  const [hd, setHd] = useState(helpdeskValues(existing));
  const [errors, setErrors] = useState<FieldMessages>({});
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const fields = helpdeskFields(hd);
    if (!fields) return setErrors({ validUntil: 'Use YYYY-MM-DD HH:MM (IST)' });
    const parsed = helpdeskItemInput.safeParse({
      kind,
      intent,
      text: text.trim() || null,
      requiresLookup: kind === 'answer' ? lookup : null,
      published,
      ...fields,
    });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setBusy(true);
    try {
      await repo.saveHelpdeskItem(id ?? repo.newHelpdeskItemId(), parsed.data);
      router.back();
    } catch (e) {
      setErrors({ _form: toUserMessage(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormScreen title={id ? 'Edit Help Desk item' : 'New Help Desk item'} error={errors._form}>
      {existing ? (
        <AppText variant="caption" tone="muted">
          {KIND_LABELS[kind]} · version {existing.version} · {existing.status}
        </AppText>
      ) : (
        <ChipGroup
          options={HELPDESK_ITEM_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))}
          selected={[kind]}
          onToggle={setKind}
          accessibilityLabel="Item type"
        />
      )}
      <AppText variant="caption" tone="muted">
        {KIND_HINTS[kind]}
      </AppText>
      {kind === 'template' ? (
        <>
          <ChipGroup
            options={HELPDESK_TEMPLATE_KEYS.map((k) => ({ value: k, label: k.replace('_', ' ') }))}
            selected={[intent]}
            onToggle={setIntent}
            accessibilityLabel="Template"
          />
          {errors.intent ? <AppText tone="danger">{errors.intent}</AppText> : null}
        </>
      ) : (
        <TextField
          label="Intent"
          value={intent}
          onChangeText={setIntent}
          error={errors.intent}
          autoCapitalize="none"
          hint="Lower case, e.g. food.lunch_time"
          required
        />
      )}
      {kind !== 'synonyms' ? (
        <TextField
          label={kind === 'quick_prompt' ? 'Prompt text' : 'Text (English)'}
          value={text}
          onChangeText={setText}
          error={errors.text}
          multiline
          required
        />
      ) : null}
      {kind === 'answer' ? (
        <>
          <AppText variant="caption" tone="muted">
            Fill from the person’s own record (signed-in app users only)
          </AppText>
          <ChipGroup
            options={[{ value: 'none', label: 'No lookup' }, ...LOOKUP_KINDS.map((k) => ({ value: k, label: k }))]}
            selected={[lookup ?? 'none']}
            onToggle={(k) => setLookup(k === 'none' ? null : (k as LookupKind))}
            accessibilityLabel="Lookup"
          />
        </>
      ) : null}
      <ToggleRow label="Published (included in the Help Desk)" value={published} onChange={setPublished} />
      <HelpdeskFieldsEditor
        v={hd}
        onChange={setHd}
        errors={errors}
        variantsLabel={kind === 'synonyms' ? 'Phrases (one per line)' : 'Ways people ask this (one per line)'}
      />
      <Button label="Save item" onPress={save} loading={busy} />
    </FormScreen>
  );
}
