-- =====================================================================
-- DayTickles — dismissed hints on the server (2026-12-18, Sense slice 5)
--
-- Until now "Got it" on a hint card was kept only on the phone
-- (AsyncStorage hints_seen_v1_<uid>), so a new phone, a reinstall or
-- clearing app data showed every hint again. Agreed 2026-12-18: keep it
-- in the account.
--
--   * hints_seen: one row per person. seen is the same map the phone
--     keeps: hint key (or 'tour:<key>') -> the version that was closed,
--     e.g. {"calendar": 2, "tour:home-explore": 2}.
--
-- The phone still keeps its copy (offline, and so a card never waits on
-- the network). The app merges the two, keeping the higher version of
-- each key, so whatever a phone already closed is carried up the first
-- time. Settings "Replay hints" empties the map.
--
-- Nothing personal: only which help cards were closed. Owner-only (RLS).
-- Nothing here counts toward anything: no triggers, no tokens.
-- Delete Account removes the row through the profiles cascade; the
-- delete-account Edge Function needs no change.
--
-- Apply by hand in the SQL Editor. Safe to run more than once.
-- =====================================================================

create table if not exists public.hints_seen (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  seen        jsonb not null default '{}'::jsonb
                check (jsonb_typeof(seen) = 'object'),
  updated_at  timestamptz not null default now()
);

alter table public.hints_seen enable row level security;

revoke all on public.hints_seen from anon;

drop policy if exists "own rows: select" on public.hints_seen;
drop policy if exists "own rows: insert" on public.hints_seen;
drop policy if exists "own rows: update" on public.hints_seen;
drop policy if exists "own rows: delete" on public.hints_seen;
create policy "own rows: select" on public.hints_seen for select to authenticated using (auth.uid() = user_id);
create policy "own rows: insert" on public.hints_seen for insert to authenticated with check (auth.uid() = user_id);
create policy "own rows: update" on public.hints_seen for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own rows: delete" on public.hints_seen for delete to authenticated using (auth.uid() = user_id);

-- ---------------------------------------------------------------------
-- Check after applying (read-only):
--   select column_name, data_type from information_schema.columns
--    where table_schema = 'public' and table_name = 'hints_seen'
--    order by ordinal_position;
--   select policyname, cmd from pg_policies where tablename = 'hints_seen';
-- ---------------------------------------------------------------------
