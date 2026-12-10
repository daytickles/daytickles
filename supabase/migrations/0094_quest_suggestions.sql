-- 0094_quest_suggestions.sql
-- "Suggest a quest" (2026-12-10): Quick Quest can send a new quest in the
-- person's own words to the DayTickles team, using the idea_suggestions
-- table from 0093. Adds kind 'quest' and an optional quest_kind (the
-- kinds in lib/quickQuests.js QUEST_KINDS). Still no user id or name.
--
-- Apply by hand in the SQL Editor, after 0093. Then redeploy the
-- notify-on-suggestion Edge Function (its push now names quests).

alter table public.idea_suggestions
  drop constraint if exists idea_suggestions_kind_check;

alter table public.idea_suggestions
  add constraint idea_suggestions_kind_check
  check (kind in ('sense', 'nudge', 'quest'));

alter table public.idea_suggestions
  add column if not exists quest_kind text
  check (quest_kind is null or quest_kind in ('notice', 'explore', 'connect', 'create', 'play'));

-- Only a quest has a quest kind.
alter table public.idea_suggestions
  drop constraint if exists idea_suggestions_quest_kind_only;

alter table public.idea_suggestions
  add constraint idea_suggestions_quest_kind_only
  check (quest_kind is null or kind = 'quest');
