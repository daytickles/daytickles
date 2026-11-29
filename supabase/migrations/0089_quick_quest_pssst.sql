-- =====================================================================
-- DayTickles — migration: Quick Quest Pssst! tag (TEMP Explore)
--
-- Adds quick_quests.pssst: an optional tag a tester in Explore mode can
-- tick when saving a Quick Quest or a Senses "Try it", meaning "I did this
-- after an Awareness cue". It is saved with that row only: it adds no
-- light, no moment and no token (award_token_on_quick_quest, 0082, is
-- unchanged and still fires once per insert).
--
-- Nullable, no default: null = not tagged, R&R, or saved before 0089.
-- The app only ever writes true (lib/quickQuests.js saveQuickQuest sends
-- the column only when tagged).
--
-- No new policy or grant: quick_quests' RLS (0082) checks only user_id
-- and kept_entry_id, and its privileges are table-level, so the new
-- column is covered. Delete Account removes it with the row (profiles
-- cascade); the delete-account Edge Function needs no change.
--
-- Apply BEFORE any build that reads it: lib/exploreCalendarData.js
-- selects pssst, so without this column every Explore moments read
-- (Home ring, Calendar, Rhythm, Stash) fails.
--
-- Applied by hand in the Supabase SQL editor. Safe to run again
-- (if not exists; comment on is idempotent).
-- =====================================================================

alter table public.quick_quests add column if not exists pssst boolean;

comment on column public.quick_quests.pssst is
  'TEMP Explore: true = done after an Awareness cue. null = not tagged, R&R, or saved before 0089.';


-- =====================================================================
-- Check after applying (not run -- paste into the SQL editor yourself).
-- Expect 1 row: pssst | boolean | YES
--
-- select column_name, data_type, is_nullable
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'quick_quests'
--    and column_name = 'pssst';
-- =====================================================================
