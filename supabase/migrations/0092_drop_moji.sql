-- 0092_drop_moji.sql
--
-- Clean-up after retiring Moji Quest (Founding Member), see
-- full_use_and_invites_spec.md. The app stopped using all of it in
-- 3a785c0; invites (0091) replaced it.
--
-- KEPT on purpose:
--   profiles.referral_code   -- now the invite code (0091)
--   photo_share_events       -- still written by Tickle Pics shares and
--                               read by Your Week
--   app_config               -- its palette columns are still used
--   profiles.subscription_plan / subscription_expires_at -- the paid plan
--                               (nobody was ever granted 'lifetime' by Moji;
--                               the one Moji ID, Vannie #25, kept the free plan)
--
-- Order matters: the sign-up trigger and the profile protection trigger
-- are rewritten first (both name Moji things), then the Moji trigger,
-- the columns (one points at a Moji table), the functions (some use a
-- Moji table's row type), and last the tables. Functions are dropped WITHOUT cascade, so
-- anything unexpected still depending on one stops the migration instead
-- of disappearing quietly.

-- 1. Invite codes get their own generator (same 8-character format).
create or replace function public.random_invite_code()
returns text
language sql
as $$
  select upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
$$;

-- 2. Sign-up: a profile with a placeholder username and an invite code.
--    Same retry loop as 0052, without the Moji enrollment row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
as $$
declare
  v_username      text;
  v_referral_code text;
  v_attempts      integer := 0;
begin
  loop
    v_attempts := v_attempts + 1;
    v_username := public.random_placeholder_username();
    v_referral_code := public.random_invite_code();
    begin
      insert into public.profiles (id, username, referral_code)
      values (new.id, v_username, v_referral_code);
      exit;
    exception when unique_violation then
      -- username and referral_code are fresh draws each attempt.
      if v_attempts >= 5 then
        raise;
      end if;
    end;
  end loop;

  return new;
end;
$$;

-- 3. Profile protection (0074, 0091) without the Moji columns.
create or replace function public.protect_profile_sensitive_columns()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.id is distinct from old.id
       or new.created_at is distinct from old.created_at
       or new.subscription_plan is distinct from old.subscription_plan
       or new.subscription_expires_at is distinct from old.subscription_expires_at
       or new.trial_started_at is distinct from old.trial_started_at
       or new.referral_code is distinct from old.referral_code
       or new.share_count_this_period is distinct from old.share_count_this_period
       or new.full_use_until is distinct from old.full_use_until
       or new.invited_by is distinct from old.invited_by
       or new.invited_at is distinct from old.invited_at
       or new.invite_qualified_at is distinct from old.invite_qualified_at
    then
      raise exception 'These profile fields cannot be changed directly'
        using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

-- 4. The trigger that kept the Moji count (it uses a Moji function).
drop trigger if exists on_founding_member_slot_status_change on public.founding_member_slots;

-- 5. The Moji columns. founding_member_number points at the Moji slots
--    table, so the columns go before the tables.
alter table public.profiles
  drop column if exists is_founding_member,
  drop column if exists founding_member_number,
  drop column if exists founding_member_granted_at,
  drop column if exists founding_member_taking_part,
  drop column if exists founding_member_reminders_enabled,
  drop column if exists founding_member_failure_message_seen,
  drop column if exists founding_member_reminder_dismissed_at;

alter table public.app_config
  drop column if exists founding_member_promo_active,
  drop column if exists founding_members_awarded_count,
  drop column if exists founding_members_cap;

-- 6. Every Moji function, whatever its arguments. Before the tables:
--    some use a Moji table's row type.
do $$
declare
  r record;
begin
  for r in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and (p.proname like '%founding_member%'
           or p.proname in ('record_founding_activity', 'try_award_founding_member'))
  loop
    execute 'drop function if exists ' || r.sig;
  end loop;
end;
$$;

-- 7. The Moji tables (with their policies and indexes).
drop table if exists
  public.founding_member_referrals,
  public.founding_member_month_result,
  public.founding_member_enrollment,
  public.founding_member_slots,
  public.founding_activity_days;

comment on column public.profiles.referral_code is
  'The account''s invite code (lib/invites.js, 0091). Made at sign-up by random_invite_code().';
comment on table public.photo_share_events is
  'One row per Tickle Pics photo share (no photo or caption). Read by Your Week.';
comment on table public.app_config is
  'Global settings, one row: the seasonal palette.';

-- 8. Check (shows in the results): should list nothing.
select p.proname as moji_function_left
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like '%founding%';
