-- =====================================================================
-- DayTickles — E&E Sense and Quests pins on the server (2026-12-18)
--
-- Until now these lived only on the phone (AsyncStorage), so a new phone,
-- a reinstall or signing out lost them. Agreed 2026-12-18:
--   * explore_sense_settings: which of the five senses are switched on
--     (was explore_senses_on_v1_<uid>). No row = never chosen = all on.
--   * explore_own_ideas: the person's own sense ideas, at most 20, words
--     at most 80 (was explore_own_ideas_v1_<uid>). The id is the phone's
--     own id ('own-...'), kept so existing pins and day copies still match.
--   * explore_pins: everything on Quests > Pinned N&N's and Sense ideas,
--     including dated ones waiting under Coming up (was
--     explore_pins_v1_<uid>). pin_id is the phone's pin id
--     ('starter:...', 'tile:...', 'own:...', 'note:...').
--   * rnr_placements.own_text / quick_quests.own_text: an own idea's words
--     on that day's copy and on its Try it quest (were
--     explore_sense_plan_v1_ / explore_sense_quest_text_v1_), so the card
--     and the Calendar title show the words on any phone.
-- The shuffle's "seen" list stays on the phone.
--
-- PRIVACY: an own idea's words were never on the server before. They are
-- now, private to their owner only (RLS below). The privacy page wording
-- changes with this (slice 5).
--
-- Nothing here counts toward anything: no triggers, no tokens.
-- Delete Account removes every row through the profiles cascade; the
-- delete-account Edge Function needs no change.
--
-- Apply by hand in the SQL Editor. Safe to run more than once.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Senses switched on
-- ---------------------------------------------------------------------
create table if not exists public.explore_sense_settings (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  senses_on   text[] not null default array['see', 'hear', 'smell', 'taste', 'touch']
                check (senses_on <@ array['see', 'hear', 'smell', 'taste', 'touch']),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Own sense ideas (at most 20 per person, checked below)
-- ---------------------------------------------------------------------
create table if not exists public.explore_own_ideas (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  id          text not null check (id ~ '^own-[a-z0-9]{1,40}$'),
  sense       text not null check (sense in ('see', 'hear', 'smell', 'taste', 'touch')),
  idea_text   text not null check (char_length(idea_text) between 1 and 80),
  created_at  timestamptz not null default now(),
  primary key (user_id, id)
);

create index if not exists explore_own_ideas_user_idx on public.explore_own_ideas (user_id, created_at desc);

-- The 20 cap, on the server too (the app already stops at 20).
create or replace function public.explore_own_ideas_cap()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if (select count(*) from public.explore_own_ideas where user_id = new.user_id) >= 20 then
    raise exception 'explore_own_ideas: at most 20 own ideas' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

drop trigger if exists explore_own_ideas_cap on public.explore_own_ideas;
create trigger explore_own_ideas_cap
  before insert on public.explore_own_ideas
  for each row execute function public.explore_own_ideas_cap();

-- ---------------------------------------------------------------------
-- Quests pins (Pinned N&N's + Sense ideas, incl. dated / Coming up)
-- ---------------------------------------------------------------------
create table if not exists public.explore_pins (
  user_id     uuid not null references public.profiles(id) on delete cascade,
  pin_id      text not null check (pin_id ~ '^(starter|tile|own|note):\S{1,80}$'),
  kind        text not null check (kind in ('nudge', 'sense', 'note')),
  slot        text check (slot is null or slot in ('morning', 'afternoon', 'evening')),
  pin_date    date,          -- dated pin: on Quests from this local day (Coming up before)
  earns       boolean not null default false,
  note_text   text check (note_text is null or char_length(note_text) between 1 and 200),
  ticked_on   date,          -- a pinned Note ticked on this local day (only that day counts)
  pinned_at   timestamptz not null default now(),
  primary key (user_id, pin_id),
  -- A Note pin carries its words; nothing else does.
  constraint explore_pins_note_text check ((kind = 'note') = (note_text is not null)),
  -- Only nudges earn tokens.
  constraint explore_pins_earns check (not earns or kind = 'nudge')
);

create index if not exists explore_pins_user_idx on public.explore_pins (user_id, pinned_at);

-- ---------------------------------------------------------------------
-- Own idea words on a day's copy and on its Try it quest
-- ---------------------------------------------------------------------
alter table public.rnr_placements
  add column if not exists own_text text
  check (own_text is null or (char_length(own_text) between 1 and 80 and starter_key like 'sense-own-%'));

alter table public.quick_quests
  add column if not exists own_text text
  check (own_text is null or (char_length(own_text) between 1 and 80 and prompt_key like 'sense-own-%'));

-- ---------------------------------------------------------------------
-- RLS: own rows only, signed-in users only. anon gets nothing.
-- ---------------------------------------------------------------------
alter table public.explore_sense_settings enable row level security;
alter table public.explore_own_ideas enable row level security;
alter table public.explore_pins enable row level security;

revoke all on public.explore_sense_settings from anon;
revoke all on public.explore_own_ideas from anon;
revoke all on public.explore_pins from anon;

do $$
declare t text;
begin
  foreach t in array array['explore_sense_settings', 'explore_own_ideas', 'explore_pins'] loop
    execute format('drop policy if exists "own rows: select" on public.%I', t);
    execute format('drop policy if exists "own rows: insert" on public.%I', t);
    execute format('drop policy if exists "own rows: update" on public.%I', t);
    execute format('drop policy if exists "own rows: delete" on public.%I', t);
    execute format('create policy "own rows: select" on public.%I for select to authenticated using (auth.uid() = user_id)', t);
    execute format('create policy "own rows: insert" on public.%I for insert to authenticated with check (auth.uid() = user_id)', t);
    execute format('create policy "own rows: update" on public.%I for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id)', t);
    execute format('create policy "own rows: delete" on public.%I for delete to authenticated using (auth.uid() = user_id)', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Check after applying (read-only):
--   select table_name, column_name, data_type from information_schema.columns
--    where table_schema = 'public'
--      and table_name in ('explore_sense_settings', 'explore_own_ideas', 'explore_pins')
--    order by table_name, ordinal_position;
--   select column_name from information_schema.columns
--    where table_schema = 'public' and table_name in ('rnr_placements', 'quick_quests') and column_name = 'own_text';
--   select polrelid::regclass, polname from pg_policy
--    where polrelid in ('public.explore_sense_settings'::regclass, 'public.explore_own_ideas'::regclass, 'public.explore_pins'::regclass);
--   select relname, relrowsecurity from pg_class
--    where relname in ('explore_sense_settings', 'explore_own_ideas', 'explore_pins');  -- expect true x3
-- ---------------------------------------------------------------------
