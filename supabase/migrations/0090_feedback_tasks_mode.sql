-- =====================================================================
-- DayTickles — migration: tester ideas per mode (TEMP closed testing)
--
-- Adds feedback_tasks.mode, so Reflect & Record (R&R) and Explore &
-- Experience (E&E) can each have their own test ideas:
--   'reflect' = shown only while the phone is in R&R
--   'explore' = shown only while the phone is in E&E
--   null      = shown in both modes (Settings, Quick Quest, sharing...)
--
-- The phone decides: the mode choice lives on the phone
-- (lib/modeChoice.js), so components/TestIdeasTab.js filters the rows it
-- reads. Before this migration the app reads every row as "both", so it
-- is safe to apply at any time. Answers are unchanged (they point at the
-- task, so each answer's mode is the task's mode).
--
-- No new policy or grant: "testers read active tasks" (0070) still
-- decides who reads what, and the column is covered by the table's
-- privileges.
--
-- TEMPORARY: dropped with the other tester tables before production
-- (feedback_pill_audit.md section 9).
--
-- Applied by hand in the Supabase SQL editor. Safe to run again
-- (if not exists; the constraint is dropped and re-added).
-- =====================================================================

alter table public.feedback_tasks add column if not exists mode text;

alter table public.feedback_tasks drop constraint if exists feedback_tasks_mode_check;
alter table public.feedback_tasks
  add constraint feedback_tasks_mode_check check (mode is null or mode in ('reflect', 'explore'));

comment on column public.feedback_tasks.mode is
  'TEMP tester ideas: reflect = R&R only, explore = E&E only, null = both modes.';


-- =====================================================================
-- Check after applying (not run -- paste into the SQL editor yourself).
-- Expect 1 row: mode | text | YES
--
-- select column_name, data_type, is_nullable
--   from information_schema.columns
--  where table_schema = 'public' and table_name = 'feedback_tasks'
--    and column_name = 'mode';
--
-- Then, to mark the current plan (Day 1 = 2026-12-03, written for R&R)
-- as R&R only, so E&E testers don't see it -- leave out any idea that
-- suits both modes (by id) if you want it shown in both:
--
-- update public.feedback_tasks
--    set mode = 'reflect'
--  where active_date between '2026-12-03' and '2026-12-19'
--    and mode is null;
-- =====================================================================
