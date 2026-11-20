-- =====================================================================
-- 0087: Goal steps earn tokens (Explore's goal-step tick)
--
-- Why: Explore's goal step (lib/exploreHome.js insertGoalStep) INSERTS a
-- private, text-less Tickle with goal_id already set. The goal-tag award
-- (award_token_on_goal_tag, 0065) fires only AFTER UPDATE OF goal_id, so
-- an entry that is created already tagged never earns -- even for a Goal
-- with "Earn tokens" on. 0065's own comment foresaw this ("If a future
-- feature ever tags a Goal at entry-creation time instead, it won't earn
-- under this trigger alone").
--
-- What: one more trigger, AFTER INSERT on tickle_entries when goal_id is
-- set, calling the SAME function as the tag award,
-- public.award_token_for_goal_tag() (0065). That function only reads NEW
-- (no OLD, no TG_OP), so it works unchanged on INSERT, and it keeps the
-- exact same rules:
--   - the Goal must be the user's own (goals.id = new.goal_id and
--     goals.user_id = new.user_id) and have earns_tokens = true;
--   - +1, reason 'goal_tag', goal_id and entry_id recorded;
--   - at most one token per (entry, goal): it skips when a 'goal_tag'
--     token_events row already exists for that entry_id + goal_id.
-- Like every other earn (0065, 0082, 0083, 0084) it does not read
-- profiles.tokens_enabled, and tokens are never taken back: deleting the
-- Tickle (the toast's Undo) sets token_events.entry_id to null and keeps
-- the token.
--
-- Today only Explore's goal step inserts a Tickle with goal_id already
-- set, so Reflect & Record's paths are unchanged (they tag an existing
-- Tickle, which still earns through the UPDATE trigger as before).
--
-- No new table or column: nothing new is stored, so the privacy and
-- delete-account pages don't change.
--
-- Safe to run more than once (drop trigger if exists, then create).
-- =====================================================================

drop trigger if exists award_token_on_goal_tag_insert on public.tickle_entries;
create trigger award_token_on_goal_tag_insert
  after insert on public.tickle_entries
  for each row
  when (new.goal_id is not null)
  execute function public.award_token_for_goal_tag();

-- ---------------------------------------------------------------------
-- Read-only checks to run afterwards (not part of the migration):
--
-- 1. The new trigger exists and is enabled ('O'):
--    select tgname, tgenabled from pg_trigger
--     where tgrelid = 'public.tickle_entries'::regclass
--       and tgname in ('award_token_on_goal_tag', 'award_token_on_goal_tag_insert');
--    -- 2 rows
--
-- 2. After a goal step on the phone, the newest goal_tag tokens:
--    select created_at, delta, reason, goal_id, entry_id
--      from public.token_events
--     where reason = 'goal_tag'
--     order by created_at desc
--     limit 5;
-- ---------------------------------------------------------------------
