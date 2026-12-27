-- Phase 7: what Gentag needs to live on the internet. Inviting someone and paying
-- for their AI, daily reminders, leaving with everything you own, and looking at
-- how it is used without looking at anyone.

create extension if not exists supabase_vault with schema vault;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

-- ───────────────────────── invitations ─────────────────────────

-- Whoever invites can include an OpenRouter key of their own, with its limit. It
-- is kept encrypted and only the people who came with that code can use it, on
-- any of their devices.
alter table public.invite_codes add column gift uuid;
alter table public.profiles add column invite_code text references public.invite_codes (code) on delete set null;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_first boolean;
  v_code text := upper(trim(coalesce(new.raw_user_meta_data ->> 'invite_code', '')));
begin
  perform pg_advisory_xact_lock(hashtext('gentag.first_user'));
  select not exists (select 1 from public.profiles) into is_first;
  if is_first then
    v_code := null;
  else
    update public.invite_codes set uses_left = uses_left - 1 where upper(code) = v_code and uses_left > 0 returning code into v_code;
    if not found then
      raise exception 'INVALID_INVITE_CODE';
    end if;
  end if;
  insert into public.profiles (id, display_name, is_owner, invite_code)
  values (new.id, new.raw_user_meta_data ->> 'display_name', is_first, v_code);
  return new;
end;
$$;

-- Nobody makes themselves the owner, nor takes someone else's present.
create or replace function public.protect_owner_flag()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user in ('authenticated', 'anon')
     and (new.is_owner is distinct from old.is_owner or new.invite_code is distinct from old.invite_code) then
    raise exception 'is_owner and invite_code cannot be changed';
  end if;
  return new;
end;
$$;

create function public.create_invite(p_uses integer, p_key text default null) returns text
language plpgsql security definer
set search_path = public
as $$
declare
  v_code text;
  v_gift uuid;
begin
  if not public.is_owner() then raise exception 'NOT_OWNER'; end if;
  -- No vowels and nothing that looks like something else: easy to dictate.
  select string_agg(substr('BCDFGHJKLMNPQRSTVWXZ2345679', 1 + get_byte(extensions.gen_random_bytes(1), 0) % 27, 1), '')
    into v_code from generate_series(1, 8);
  if nullif(trim(p_key), '') is not null then
    v_gift := vault.create_secret(trim(p_key), 'invite ' || v_code, 'OpenRouter key included in an invitation');
  end if;
  insert into public.invite_codes (code, uses_left, created_by, gift)
  values (v_code, least(greatest(p_uses, 1), 50), auth.uid(), v_gift);
  return v_code;
end;
$$;

-- The key that came with your invitation, if it did.
create function public.gift_key() returns text
language sql stable security definer
set search_path = public
as $$
  select s.decrypted_secret
    from public.profiles p
    join public.invite_codes i on i.code = p.invite_code
    join vault.decrypted_secrets s on s.id = i.gift
   where p.id = auth.uid();
$$;

create function public.forget_gift() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from vault.secrets where id = old.gift;
  return old;
end;
$$;
create trigger invite_codes_forget_gift after delete on public.invite_codes
  for each row when (old.gift is not null) execute function public.forget_gift();

-- ───────────────────────── leaving ─────────────────────────

-- The app empties your folder first, because files can only be deleted through
-- their own door. Everything else hangs from the account and goes with it.
create function public.delete_account() returns void
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if public.is_owner() and exists (select 1 from public.profiles where id <> uid) then
    raise exception 'OWNER_STAYS';
  end if;
  if exists (select 1 from storage.objects where bucket_id = 'media' and (storage.foldername(name))[1] = uid::text) then
    raise exception 'MEDIA_LEFT';
  end if;
  delete from auth.users where id = uid;
end;
$$;

-- ───────────────────────── reminders ─────────────────────────

create table public.reminders (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  at time not null,
  -- A zone that doesn't exist fails here, and not when it is time to remind everyone.
  time_zone text not null check ((timestamptz '2026-01-01' at time zone time_zone) is not null),
  last_day date
);
alter table public.reminders enable row level security;
create policy "own rows" on public.reminders for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create table public.push_devices (
  endpoint text primary key
    -- Our server writes to this address: only the ones that deliver notifications.
    check (length(endpoint) < 1000 and endpoint ~
      '^https://(fcm\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)/'),
  user_id uuid not null references auth.users (id) on delete cascade,
  p256dh text not null check (length(p256dh) < 200),
  auth text not null check (length(auth) < 100),
  seen_at timestamptz not null default now()
);
create index push_devices_user_idx on public.push_devices (user_id);
alter table public.push_devices enable row level security;
create policy "own devices: read" on public.push_devices for select using (user_id = auth.uid());
create policy "own devices: delete" on public.push_devices for delete using (user_id = auth.uid());

-- A device belongs to whoever is using it now.
create function public.save_device(p_endpoint text, p_p256dh text, p_auth text) returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if auth.uid() is null then raise exception 'NOT_SIGNED_IN'; end if;
  insert into public.push_devices (endpoint, user_id, p256dh, auth) values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, seen_at = now();
  -- The ten last ones are plenty.
  delete from public.push_devices where user_id = auth.uid() and endpoint not in (
    select endpoint from public.push_devices where user_id = auth.uid() order by seen_at desc limit 10);
end;
$$;

-- Who has to be reminded right now, and notes that it has been done. Someone who
-- has already practised today is left in peace. After a week of silence it
-- insists only once a week, and after two months it stops.
create function public.take_reminders(p_now timestamptz default now())
returns table (user_id uuid, lang text, silent integer)
language sql security definer
set search_path = public
as $$
  with here as (
    select r.user_id, r.at, r.last_day, (p_now at time zone r.time_zone)::date as today,
           (p_now at time zone r.time_zone)::time as clock
      from reminders r
  ), due as (
    select h.user_id, h.today,
           h.today - coalesce((select max(s.day) from study_sessions s where s.user_id = h.user_id), p.created_at::date) as silent,
           coalesce(p.settings ->> 'uiLanguage', 'en') as lang
      from here h join profiles p on p.id = h.user_id
     where h.clock >= h.at and h.clock < h.at + interval '2 hours'
       and (h.last_day is null or h.last_day < h.today)
       and exists (select 1 from push_devices d where d.user_id = h.user_id)
  ), taken as (
    update reminders r set last_day = d.today from due d
     where r.user_id = d.user_id and d.silent > 0 and d.silent <= 60 and (d.silent <= 7 or d.silent % 7 = 0)
    returning r.user_id
  )
  select d.user_id, d.lang, d.silent from due d join taken using (user_id);
$$;

-- Every five minutes. The app signs and sends them: it answers with the devices
-- that no longer exist, and the next time they are forgotten.
create function public.send_reminders() returns integer
language plpgsql security definer
set search_path = public
as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'gentag_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'gentag_remind_secret');
  v_list jsonb;
begin
  delete from push_devices where endpoint in (
    select jsonb_array_elements_text(r.content::jsonb -> 'gone')
      from net._http_response r where r.status_code = 200 and r.content like '{"gone":[%');
  if v_url is null or v_secret is null then return 0; end if;
  select jsonb_agg(jsonb_build_object('endpoint', d.endpoint, 'p256dh', d.p256dh, 'auth', d.auth, 'lang', t.lang, 'silent', t.silent))
    into v_list from take_reminders() t join push_devices d on d.user_id = t.user_id;
  if v_list is null then return 0; end if;
  perform net.http_post(
    url := rtrim(v_url, '/') || '/api/remind',
    headers := jsonb_build_object('content-type', 'application/json', 'authorization', 'Bearer ' || v_secret),
    body := jsonb_build_object('list', v_list),
    timeout_milliseconds := 20000);
  return jsonb_array_length(v_list);
end;
$$;

-- Where the app lives and the password they share. `npm run online` calls it.
create function public.set_reminders(p_url text, p_secret text) returns void
language plpgsql security definer
set search_path = public
as $$
begin
  delete from vault.secrets where name in ('gentag_url', 'gentag_remind_secret');
  perform vault.create_secret(p_url, 'gentag_url'), vault.create_secret(p_secret, 'gentag_remind_secret');
end;
$$;

select cron.schedule('gentag-reminders', '*/5 * * * *', 'select public.send_reminders()');
-- It writes down every run, for ever, and the free plan has 500 MB.
select cron.schedule('gentag-tidy', '17 3 * * 0', $$delete from cron.job_run_details where end_time < now() - interval '7 days'$$);

-- ───────────────────────── learning from use ─────────────────────────

-- Everything the analysis can look at, only from people who said yes and with no
-- names: each one is a letter and a number that change every time.
create function public.insights(p_days integer default 90) returns jsonb
language sql volatile security definer
set search_path = public
as $$
  with people as materialized (
    select 'p' || row_number() over (order by random()) as who, p.*
      from profiles p where p.consent_at is not null
  ), since as (select now() - make_interval(days => p_days) as t),
  work as (
    select who, date_trunc('week', s.day)::date as week, s.day, s.kind, s.seconds
      from study_sessions s join people p on p.id = s.user_id, since where s.started_at >= since.t
  ), answers as (
    select who, r.*, i.target, i.kind as item_kind, i.mnemonic is not null as has_trick, c.direction, t.catalog_text_id is not null as ours
      from review_logs r join people p on p.id = r.user_id join cards c on c.id = r.card_id join items i on i.id = c.item_id
      left join texts t on t.id = i.text_id, since where r.reviewed_at >= since.t
  )
  select jsonb_build_object(
    'days', p_days,
    'said_no', (select count(*) from profiles where consent_version is not null and consent_at is null),
    'people', (select jsonb_agg(jsonb_build_object('who', who, 'learns', target_language, 'speaks', base_language, 'level', level,
        'reason', reason, 'goal', weekly_goal_minutes, 'weeks_here', (current_date - created_at::date) / 7, 'settings', settings - 'models')) from people),
    'weeks', (select jsonb_agg(w) from (
      select who, week, count(distinct day) as days, sum(seconds) / 60 as minutes, count(*) as stretches,
             (select jsonb_object_agg(kind, m) from (select k.kind, sum(k.seconds) / 60 as m from work k
               where k.who = work.who and k.week = work.week group by k.kind) x) as minutes_by_kind
        from work group by who, week order by who, week) w),
    'texts', (select jsonb_agg(x) from (
      select ct.language, ct.slug, ct.level, count(distinct t.user_id) as started,
             jsonb_object_agg(coalesce(st.step, 'none'), jsonb_build_object('people', st.people, 'score', st.score)) as steps
        from texts t join people p on p.id = t.user_id join catalog_texts ct on ct.id = t.catalog_text_id
        left join lateral (select s.step, count(distinct s.user_id) as people, round(avg(s.best_score)::numeric, 2) as score
          from text_steps s join texts t2 on t2.id = s.text_id join people p2 on p2.id = s.user_id
         where t2.catalog_text_id = ct.id group by s.step) st on true
       group by ct.id, ct.language, ct.slug, ct.level, ct.position order by ct.language, ct.position) x),
    'own_texts', (select jsonb_agg(x) from (
      select who, source_type, count(*) as texts, count(*) filter (where status <> 'new') as studied, count(*) filter (where path_position is not null) as in_path
        from texts t join people p on p.id = t.user_id where t.catalog_text_id is null group by who, source_type) x),
    'answers', (select jsonb_build_object(
      'total', count(*), 'forgotten', count(*) filter (where rating = 1),
      'retention_when_due', round(avg((rating > 1)::integer) filter (where state = 2)::numeric, 3),
      'with_trick', round(avg((rating > 1)::integer) filter (where state = 2 and has_trick)::numeric, 3),
      'without_trick', round(avg((rating > 1)::integer) filter (where state = 2 and not has_trick)::numeric, 3),
      'median_ms', percentile_cont(0.5) within group (order by duration_ms)) from answers),
    -- What someone wrote themselves is only shown as theirs, not as a word.
    'hard_cards', (select jsonb_agg(x) from (
      select target, direction, count(*) as answers, count(distinct who) as people, round(avg((rating = 1)::integer)::numeric, 2) as forgotten
        from answers where ours group by target, direction having count(*) >= 4 and avg((rating = 1)::integer) >= 0.3
       order by avg((rating = 1)::integer) desc, count(*) desc limit 60) x),
    'recitals', (select jsonb_agg(x) from (
      select who, count(*) as times, round(avg(accuracy)::numeric, 2) as accuracy, max(accuracy) as best from recitations r join people p on p.id = r.user_id, since
       where r.created_at >= since.t group by who) x),
    'writings', (select jsonb_agg(x) from (
      select who, r.created_at::date as day, r.prompt, r.original, r.corrected, r.feedback -> 'mistakes' as mistakes from writings r join people p on p.id = r.user_id, since
       where r.created_at >= since.t order by r.created_at desc limit 200) x),
    'coach', (select jsonb_agg(x) from (
      select who, m.created_at::date as day, m.role, left(m.content, 1500) as content, m.proposals from coach_messages m join people p on p.id = m.user_id, since
       where m.created_at >= since.t order by m.created_at desc limit 300) x),
    'events', (select jsonb_agg(x) from (
      select e.name, e.props - 'ms' - 'message' - 'score' as props, count(*) as times, count(distinct who) as people,
             round(avg((e.props ->> 'ms')::numeric)) as ms, round(avg((e.props ->> 'score')::numeric), 2) as score
        from events e join people p on p.id = e.user_id, since where e.at >= since.t and e.name <> 'error'
       group by 1, 2 order by times desc limit 400) x),
    'errors', (select jsonb_agg(x) from (
      select e.props ->> 'message' as message, e.props ->> 'screen' as screen, e.app_version, count(*) as times, count(distinct who) as people, max(e.at) as last
        from events e join people p on p.id = e.user_id, since where e.at >= since.t and e.name = 'error'
       group by 1, 2, 3 order by times desc limit 100) x),
    -- What was the last thing done in each visit: where people leave.
    'last_screen', (select jsonb_object_agg(screen, n) from (
      select screen, count(*) as n from (
        select distinct on (e.visit_id) e.props ->> 'screen' as screen from events e join people p on p.id = e.user_id, since
         where e.name = 'screen' and e.at >= since.t order by e.visit_id, e.at desc) v group by screen) x)
  );
$$;

-- ───────────────────────── who can call what ─────────────────────────
-- New functions can be called by anyone unless told otherwise.

revoke execute on function public.create_invite(integer, text), public.gift_key(), public.delete_account(), public.save_device(text, text, text),
  public.take_reminders(timestamptz), public.send_reminders(), public.set_reminders(text, text), public.insights(integer), public.forget_gift() from public, anon, authenticated;
grant execute on function public.create_invite(integer, text), public.gift_key(), public.delete_account(), public.save_device(text, text, text) to authenticated;
grant execute on function public.insights(integer), public.take_reminders(timestamptz), public.set_reminders(text, text) to service_role;
