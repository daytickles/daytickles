-- 0091_invites_full_use.sql
--
-- Polaroid invites (full_use_and_invites_spec.md, slice 4).
--
-- Every account already has profiles.referral_code (8 characters, from
-- the retired Moji Quest); it is now the invite code. A new account can
-- enter a friend's code (or the app reads it from the Play Store install
-- link) within 7 days of signing up. The friend then gets 4 months of
-- full use instead of 3. Once the friend has opened the app on 10 of
-- their first 14 days, the inviter gets one more month of full use
-- (counted from today if their full use had already ended), once per
-- friend, with no limit on friends.
--
-- profiles.full_use_until: when full use ends. null = the default,
-- 90 days after trial_started_at (lib/freemiumCaps.js fullUseEndsAt).
-- Written only by the functions below (protected from the client).

alter table public.profiles
  add column if not exists full_use_until timestamptz,
  add column if not exists invited_by uuid references public.profiles(id) on delete set null,
  add column if not exists invited_at timestamptz,
  add column if not exists invite_qualified_at timestamptz,
  add column if not exists invite_link_on boolean not null default true;

comment on column public.profiles.full_use_until is
  'When full use ends; null = trial_started_at + 90 days. Set only by redeem_invite_code / record_active_day.';
comment on column public.profiles.invited_by is
  'The account whose invite code this account entered (one per account, within 7 days of sign-up).';
comment on column public.profiles.invite_link_on is
  'Show the invite link on shared Polaroids and in shared text. The user''s own switch in Settings.';

-- Days the app was opened (one row per user per local day). Only kept
-- for invited accounts that have not qualified yet: the app records a
-- day only while invited_by is set and invite_qualified_at is null.
create table if not exists public.active_days (
  user_id uuid not null references public.profiles(id) on delete cascade,
  day date not null,
  primary key (user_id, day)
);
alter table public.active_days enable row level security;
drop policy if exists "own active days read" on public.active_days;
create policy "own active days read" on public.active_days
  for select to authenticated using (user_id = auth.uid());
-- No insert/update/delete policies: rows are written by record_active_day only.

-- One row per friend who qualified (so each friend counts once).
create table if not exists public.invite_rewards (
  friend_id uuid primary key references public.profiles(id) on delete cascade,
  inviter_id uuid not null references public.profiles(id) on delete cascade,
  rewarded_at timestamptz not null default now()
);
create index if not exists idx_invite_rewards_inviter on public.invite_rewards (inviter_id);
alter table public.invite_rewards enable row level security;
drop policy if exists "own invite rewards read" on public.invite_rewards;
create policy "own invite rewards read" on public.invite_rewards
  for select to authenticated using (inviter_id = auth.uid() or friend_id = auth.uid());

-- Re-created from 0074 with the four new protected columns added.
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
       or new.is_founding_member is distinct from old.is_founding_member
       or new.founding_member_number is distinct from old.founding_member_number
       or new.founding_member_granted_at is distinct from old.founding_member_granted_at
       or new.founding_member_taking_part is distinct from old.founding_member_taking_part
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

-- { redeemed: true } or { redeemed: false, reason }.
-- reason: not_signed_in | already_redeemed | too_late | invalid_code | self_referral
create or replace function public.redeem_invite_code(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_inviter uuid;
  v_start timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('redeemed', false, 'reason', 'not_signed_in');
  end if;
  select * into v_me from public.profiles where id = v_uid for update;
  if v_me.invited_by is not null then
    return jsonb_build_object('redeemed', false, 'reason', 'already_redeemed');
  end if;
  v_start := coalesce(v_me.trial_started_at, v_me.created_at);
  if now() - v_start > interval '7 days' then
    return jsonb_build_object('redeemed', false, 'reason', 'too_late');
  end if;
  select id into v_inviter from public.profiles
    where referral_code = upper(trim(coalesce(p_code, '')));
  if v_inviter is null then
    return jsonb_build_object('redeemed', false, 'reason', 'invalid_code');
  end if;
  if v_inviter = v_uid then
    return jsonb_build_object('redeemed', false, 'reason', 'self_referral');
  end if;
  update public.profiles
    set invited_by = v_inviter,
        invited_at = now(),
        full_use_until = greatest(coalesce(full_use_until, v_start + interval '90 days'), v_start + interval '120 days')
    where id = v_uid;
  return jsonb_build_object('redeemed', true);
end;
$$;

-- Records today as an active day for an invited, not-yet-qualified
-- account, and qualifies it on its 10th active day within its first
-- 14 days (sign-up day included; one day of slack either side for time
-- zones). p_day is the phone's local date; anything more than a day
-- away from the server's date is ignored.
-- Returns { qualified: true } on the call that qualifies, else {}.
create or replace function public.record_active_day(p_day date)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_me public.profiles%rowtype;
  v_start date;
  v_days int;
begin
  if v_uid is null or p_day is null or p_day < current_date - 1 or p_day > current_date + 1 then
    return '{}'::jsonb;
  end if;
  select * into v_me from public.profiles where id = v_uid for update;
  if v_me.invited_by is null or v_me.invite_qualified_at is not null then
    return '{}'::jsonb;
  end if;
  v_start := coalesce(v_me.trial_started_at, v_me.created_at)::date;
  if p_day > v_start + 14 then
    return '{}'::jsonb; -- the window has passed; no more counting
  end if;
  insert into public.active_days (user_id, day) values (v_uid, p_day)
    on conflict do nothing;
  select count(*) into v_days from public.active_days
    where user_id = v_uid and day between v_start - 1 and v_start + 14;
  if v_days < 10 then
    return '{}'::jsonb;
  end if;

  update public.profiles set invite_qualified_at = now() where id = v_uid;
  insert into public.invite_rewards (friend_id, inviter_id) values (v_uid, v_me.invited_by)
    on conflict do nothing;
  if found then
    update public.profiles
      set full_use_until = greatest(
            coalesce(full_use_until, coalesce(trial_started_at, created_at) + interval '90 days'),
            now()
          ) + interval '30 days'
      where id = v_me.invited_by;
  end if;
  -- Active days were only needed to qualify.
  delete from public.active_days where user_id = v_uid;
  return jsonb_build_object('qualified', true);
end;
$$;

revoke execute on function public.redeem_invite_code(text) from public, anon;
grant execute on function public.redeem_invite_code(text) to authenticated;
revoke execute on function public.record_active_day(date) from public, anon;
grant execute on function public.record_active_day(date) to authenticated;
