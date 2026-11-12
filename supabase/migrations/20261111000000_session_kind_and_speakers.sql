-- Redesign Plan 1 (owner decisions D1, D2, D4 — 10 Nov 2026).
--
-- Additive only: two defaulted columns on sessions and session drafts, and two
-- new tables for speakers. Nothing existing is renamed, dropped or rewritten, so
-- older app builds keep working unchanged.

-- ===================================================== session kind and audience
-- kind: how the website groups programme sessions (shown as a chip on Schedule).
-- audience_categories: registration categories a session is recommended for; an
-- empty list means everyone. It recommends only and never hides a session.
alter table public.session_drafts
  add column kind text
    check (kind in ('ceremony', 'roundtable', 'pitch', 'breakout', 'networking', 'cultural', 'excursion')),
  add column audience_categories text[] not null default '{}'
    check (audience_categories <@ array['delegate', 'student', 'startup_founder', 'investor', 'mentor',
                                        'faculty_guest', 'media', 'other']);

alter table public.sessions
  add column kind text
    check (kind in ('ceremony', 'roundtable', 'pitch', 'breakout', 'networking', 'cultural', 'excursion')),
  add column audience_categories text[] not null default '{}'
    check (audience_categories <@ array['delegate', 'student', 'startup_founder', 'investor', 'mentor',
                                        'faculty_guest', 'media', 'other']);

-- ================================================================== speakers
-- Speakers on the programme, per event. No phone number or e-mail is kept here.
-- Written only through the api (saveSpeaker, withdrawSpeaker); never deleted.
create table public.speakers (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  event_id text not null references public.events (id) on delete restrict,
  name text not null check (char_length(name) between 2 and 120),
  title text check (char_length(title) <= 120),
  organisation text check (char_length(organisation) <= 160),
  bio text not null default '' check (char_length(bio) <= 1500),
  -- The speaker's own app account, so Schedule can show them "Your session".
  user_id uuid references public.profiles (id) on delete set null,
  publication_status text not null default 'draft' check (publication_status in ('draft', 'published', 'withdrawn')),
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index speakers_event on public.speakers (event_id);
create index speakers_user on public.speakers (user_id) where user_id is not null;
create trigger speakers_touch before insert or update on public.speakers
  for each row execute function app.touch_row();

-- Who speaks in which session, in order. Replaced as a whole by setSessionSpeakers.
create table public.session_speakers (
  session_id text not null references public.sessions (id) on delete cascade,
  speaker_id text not null references public.speakers (id) on delete cascade,
  role text not null check (role in ('chief_guest', 'keynote', 'moderator', 'panelist', 'speaker')),
  sort_order integer not null default 0 check (sort_order between 0 and 99),
  primary key (session_id, speaker_id)
);
create index session_speakers_speaker on public.session_speakers (speaker_id);

-- ==================================================================== reads
alter table public.speakers enable row level security;
alter table public.session_speakers enable row level security;

create policy speakers_read on public.speakers for select to anon, authenticated
  using (event_id = (select app.content_event_id())
         and (publication_status = 'published' or (select app.is_super_admin())));

-- A link is visible when both ends are: the session under sessions_read, the speaker under speakers_read.
create policy session_speakers_read on public.session_speakers for select to anon, authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id)
         and exists (select 1 from public.speakers p where p.id = speaker_id));

-- No write policies: every change goes through the api. Narrowed here as well, as for sessions.
revoke insert, update, delete on public.speakers, public.session_speakers from anon, authenticated;
