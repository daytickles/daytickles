-- A Note counts toward nothing. Do not add triggers or reads that count Notes.
-- =====================================================================
-- DayTickles — Notes (Nudges & Notes)
--
-- A Note is a short reminder-to-self the user places on a day (plan_date,
-- a local calendar date, the same convention as rnr_placements.plan_date
-- and tickle_entries.entry_date) in one slot: Morning, Afternoon or
-- Evening. It can be ticked off (done_at set) or deleted. Only the owner
-- ever sees these rows.
--
-- A Note is not a tile, a Tickle or a Quick Note: no link to
-- rnr_placements, tickle_entries or token_events, no triggers, no token
-- awards. It is never a Quest dot, a Vibe, a streak day, a moment, or
-- part of Your Week, the Calendar, the Stash or the ring.
--
-- Delete Account removes everything through the profiles cascade
-- (auth.users -> profiles -> this table); the delete-account Edge
-- Function needs no change.
--
-- Applied by hand in the SQL editor. Safe to run once.
-- =====================================================================

create table if not exists public.rnr_notes (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  plan_date    date not null,
  slot         text not null check (slot in ('morning', 'afternoon', 'evening')),
  note_text    text not null check (char_length(note_text) between 1 and 200),
  done_at      timestamptz,
  position     integer not null default 0,
  created_at   timestamptz not null default now()
);

create index if not exists rnr_notes_user_date_idx on public.rnr_notes (user_id, plan_date);

comment on column public.rnr_notes.plan_date is
  'The local calendar date this Note is placed on (same convention as rnr_placements.plan_date).';
comment on column public.rnr_notes.done_at is
  'Null = open; set = ticked off. A Note counts toward nothing, done or not.';

-- ---------------------------------------------------------------------
-- RLS: own rows only, signed-in users only. anon gets nothing.
-- ---------------------------------------------------------------------

alter table public.rnr_notes enable row level security;

revoke all on public.rnr_notes from anon;

create policy "users can view their own rnr notes"
  on public.rnr_notes for select to authenticated
  using (auth.uid() = user_id);

create policy "users can insert their own rnr notes"
  on public.rnr_notes for insert to authenticated
  with check (auth.uid() = user_id);

create policy "users can update their own rnr notes"
  on public.rnr_notes for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "users can delete their own rnr notes"
  on public.rnr_notes for delete to authenticated
  using (auth.uid() = user_id);

-- Check after applying (read-only):
--   select column_name, data_type, is_nullable from information_schema.columns
--    where table_schema = 'public' and table_name = 'rnr_notes' order by ordinal_position;
--   select polname from pg_policy where polrelid = 'public.rnr_notes'::regclass;
--   select tgname from pg_trigger where tgrelid = 'public.rnr_notes'::regclass and not tgisinternal;  -- expect none
