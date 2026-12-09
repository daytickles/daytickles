-- 0093_idea_suggestions.sql
-- "Suggest it" (2026-12-10): a person can send one of their own Sense
-- ideas (E&E) or Nudge tiles to the DayTickles team, to be considered for
-- the built-in lists. Only when they tap Suggest it and confirm.
--
-- No user id or name is stored: only the words, what kind of idea it is
-- and (for a Sense idea) its sense. Anyone signed in may add a row;
-- nobody can read, change or delete rows from the app. The team reads
-- them in the dashboard. A Database Webhook on INSERT calls the
-- notify-on-suggestion Edge Function, which pushes a note to the team's
-- phone (supabase/functions/notify-on-suggestion, setup steps in
-- idea_suggestions_setup.md).
--
-- Apply by hand in the SQL Editor.

create table if not exists public.idea_suggestions (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('sense', 'nudge')),
  sense       text check (sense is null or sense in ('see', 'hear', 'smell', 'taste', 'touch')),
  idea_text   text not null check (char_length(btrim(idea_text)) between 1 and 80),
  reviewed    boolean not null default false,   -- the team's own tick
  created_at  timestamptz not null default now(),
  -- A Sense idea has its sense; a Nudge has none.
  check ((kind = 'sense') = (sense is not null))
);

alter table public.idea_suggestions enable row level security;

create policy "signed-in users suggest ideas"
  on public.idea_suggestions for insert
  to authenticated
  with check (auth.uid() is not null and reviewed = false);

-- No select, update or delete policies: rows can't be read back or
-- changed from the app.
