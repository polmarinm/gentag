-- Phase 1 of docs/PLAN.md: sentences as the unit of every text, a shared catalog
-- of real texts, the learning path, practice time, and an activity log.
--
-- Writes that must survive a bad connection are functions that take an id made
-- on the device: sending the same one twice changes nothing.

-- ───────────────────────── profiles ─────────────────────────

-- Languages are now ISO codes ("da"), not English names ("Danish").
do $$
declare m record;
begin
  for m in select * from (values
    ('English','en'),('Spanish','es'),('Catalan','ca'),('French','fr'),('German','de'),('Italian','it'),
    ('Portuguese','pt'),('Dutch','nl'),('Norwegian','nb'),('Swedish','sv'),('Danish','da'),('Finnish','fi'),
    ('Icelandic','is'),('Polish','pl'),('Czech','cs'),('Russian','ru'),('Ukrainian','uk'),('Greek','el'),
    ('Turkish','tr'),('Arabic','ar'),('Hebrew','he'),('Persian','fa'),('Hindi','hi'),('Japanese','ja'),
    ('Korean','ko'),('Mandarin Chinese','zh'),('Cantonese','yue'),('Vietnamese','vi'),('Thai','th'),
    ('Indonesian','id')) v(name, code)
  loop
    update public.profiles set base_language = m.code where base_language = m.name;
    update public.profiles set target_language = m.code where target_language = m.name;
  end loop;
end $$;

alter table public.profiles
  add column level smallint not null default 0 check (level between 0 and 5),  -- 0 = from zero
  add column path_start integer not null default 0,         -- first catalog position of this learner's path
  add column weekly_goal_minutes integer not null default 90 check (weekly_goal_minutes between 10 and 2000),
  add column consent_version text,                          -- which data notice was accepted
  add column consent_at timestamptz;

-- ───────────────────────── catalog (shared, read-only) ─────────────────────────
-- Real texts written by people. Filled by a script with the service role;
-- learners can only read what is published.

create table public.catalog_texts (
  id uuid primary key default gen_random_uuid(),
  language text not null,                    -- ISO code of the text
  slug text not null,                        -- "gsn-0009", "phrases-greetings"
  kind text not null check (kind in ('story', 'phrases')),
  level smallint not null check (level between 1 and 5),
  position integer not null,                 -- order in the path
  title text not null,
  titles jsonb not null default '{}'::jsonb, -- title by base language: {"es": "…"}
  cover_path text,
  source text not null,
  source_url text,
  license text not null,
  credits jsonb not null default '{}'::jsonb, -- {author, illustrator, translator}
  published boolean not null default false,
  created_at timestamptz not null default now(),
  unique (language, slug)
);
create index catalog_texts_path_idx on public.catalog_texts (language, position);

create table public.catalog_sentences (
  id uuid primary key default gen_random_uuid(),
  text_id uuid not null references public.catalog_texts (id) on delete cascade,
  position integer not null,
  paragraph integer not null default 0,
  content text not null,
  translations jsonb not null default '{}'::jsonb, -- {"es": "…"}
  reading text,                              -- furigana, pinyin…
  audio_path text,
  image_path text,
  words jsonb,                               -- [{t, s, e}]: word timings in the audio
  unique (text_id, position)
);

create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  text_id uuid not null references public.catalog_texts (id) on delete cascade,
  sentence_id uuid references public.catalog_sentences (id) on delete set null,
  position integer not null,
  target text not null,
  meanings jsonb not null default '{}'::jsonb, -- {"es": "…"}
  kind text,
  reading text,
  audio_path text,
  unique (text_id, position)
);

alter table public.catalog_texts enable row level security;
alter table public.catalog_sentences enable row level security;
alter table public.catalog_items enable row level security;
create policy "published: read" on public.catalog_texts for select to authenticated using (published);
create policy "published: read" on public.catalog_sentences for select to authenticated
  using (exists (select 1 from public.catalog_texts t where t.id = text_id and t.published));
create policy "published: read" on public.catalog_items for select to authenticated
  using (exists (select 1 from public.catalog_texts t where t.id = text_id and t.published));

-- ───────────────────────── texts → sentences ─────────────────────────

alter table public.texts
  drop column audio_path,
  drop column segments,
  drop column translation,
  drop column segment_translations,
  alter column collection_id drop not null,  -- catalog texts belong to no collection
  add column catalog_text_id uuid references public.catalog_texts (id) on delete set null,
  add column level smallint,
  add column path_position double precision, -- null = not in the path
  drop constraint texts_source_type_check,
  add constraint texts_source_type_check
    check (source_type in ('paste', 'photo', 'video', 'audio', 'writing', 'catalog')),
  add constraint texts_catalog_once unique (user_id, catalog_text_id);

-- A sentence sounds like its own audio_path or, for videos and audio files,
-- like the start_s–end_s stretch of the text's media_path.
create table public.sentences (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text_id uuid not null references public.texts (id) on delete cascade,
  position integer not null,
  paragraph integer not null default 0,
  content text not null,
  translation text,
  reading text,
  audio_path text,
  image_path text,
  start_s double precision,
  end_s double precision,
  words jsonb,
  created_at timestamptz not null default now()
);
create index sentences_text_idx on public.sentences (text_id, position);

alter table public.items
  add column sentence_id uuid references public.sentences (id) on delete set null,
  add column position integer not null default 0,
  add column reading text;

-- The five steps of each text on the path.
create table public.text_steps (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text_id uuid not null references public.texts (id) on delete cascade,
  step text not null check (step in ('listen', 'understand', 'build', 'produce', 'recite')),
  times integer not null default 1,
  best_score double precision,
  first_done_at timestamptz not null default now(),
  last_done_at timestamptz not null default now(),
  primary key (user_id, text_id, step)
);

-- ───────────────────────── practice time ─────────────────────────

-- One row per stretch of practice. The device sends it again as it grows.
alter table public.study_sessions
  drop constraint study_sessions_kind_check,
  add constraint study_sessions_kind_check check (kind in
    ('review', 'text', 'listen', 'understand', 'build', 'dictation', 'speak', 'recite', 'writing')),
  add column day date not null default current_date,          -- the learner's local day
  add column seconds integer not null default 0 check (seconds between 0 and 6 * 3600),
  add column points integer not null default 0 check (points between 0 and 10000),
  add constraint study_sessions_day_check
    check (day between (started_at at time zone 'UTC')::date - 1 and (started_at at time zone 'UTC')::date + 1),
  -- You can't have practised for longer than the clock says.
  add constraint study_sessions_within_clock_check
    check (ended_at is null or seconds <= extract(epoch from ended_at - started_at) + 5);
create index study_sessions_day_idx on public.study_sessions (user_id, day);

-- ───────────────────────── reviews ─────────────────────────

alter table public.review_logs
  add column card_before jsonb,                               -- to undo a mistaken answer
  add column unlocked_production boolean not null default false;
create index review_logs_card_idx on public.review_logs (card_id);

-- ───────────────────────── activity log ─────────────────────────

-- What people do in the app, to find patterns. Only written once the learner has
-- accepted the data notice. Learners can read their own; nobody can edit it.
create table public.events (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  at timestamptz not null,
  received_at timestamptz not null default now(),
  visit_id uuid,
  name text not null check (length(name) between 1 and 60),
  props jsonb not null default '{}'::jsonb check (pg_column_size(props) < 4000),
  app_version text
);
create index events_user_idx on public.events (user_id, at);
create index events_name_idx on public.events (name, at);

alter table public.events enable row level security;
create policy "own events: read" on public.events for select using (user_id = auth.uid());
create policy "own events: add with consent" on public.events for insert
  with check (user_id = auth.uid()
              and exists (select 1 from public.profiles p where p.id = auth.uid() and p.consent_at is not null));

alter table public.sentences enable row level security;
alter table public.text_steps enable row level security;
create policy "own rows" on public.sentences for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "own rows" on public.text_steps for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ───────────────────────── functions ─────────────────────────
-- All run as the caller, so Row Level Security applies inside them too.

-- Saves one answer: the card's next state and its log, together or not at all.
-- 'duplicate' = already saved. 'stale' = this showing of the card was already
-- answered (a double tap, or another device). 'gone' = the card was deleted.
create function public.record_review(
  p_id uuid, p_card_id uuid, p_prev_reps integer, p_rating smallint, p_next jsonb,
  p_duration_ms integer, p_reviewed_at timestamptz, p_unlock_production boolean default false
) returns text
language plpgsql
set search_path = public
as $$
declare
  c public.cards;
  unlocked boolean := false;
begin
  if p_rating not between 1 and 4 then raise exception 'invalid rating'; end if;
  if exists (select 1 from review_logs where id = p_id) then return 'duplicate'; end if;

  select * into c from cards where id = p_card_id for update;
  if not found then return 'gone'; end if;
  if c.reps <> p_prev_reps then return 'stale'; end if;

  update cards set
    due = (p_next ->> 'due')::timestamptz,
    stability = (p_next ->> 'stability')::double precision,
    difficulty = (p_next ->> 'difficulty')::double precision,
    scheduled_days = (p_next ->> 'scheduled_days')::double precision,
    learning_steps = (p_next ->> 'learning_steps')::integer,
    reps = c.reps + 1,
    lapses = (p_next ->> 'lapses')::integer,
    state = (p_next ->> 'state')::smallint,
    last_review = least(p_reviewed_at, now())
  where id = c.id;

  if p_unlock_production and c.direction = 'recognition' then
    insert into cards (item_id, direction) values (c.item_id, 'production')
    on conflict (item_id, direction) do nothing;
    unlocked := found;
  end if;

  insert into review_logs (id, card_id, rating, state, stability, difficulty, scheduled_days,
                           duration_ms, reviewed_at, card_before, unlocked_production)
  values (p_id, c.id, p_rating, c.state, (p_next ->> 'stability')::double precision,
          (p_next ->> 'difficulty')::double precision, (p_next ->> 'scheduled_days')::double precision,
          least(greatest(p_duration_ms, 0), 300000), least(p_reviewed_at, now()),
          jsonb_build_object('due', c.due, 'stability', c.stability, 'difficulty', c.difficulty,
                             'scheduled_days', c.scheduled_days, 'learning_steps', c.learning_steps,
                             'reps', c.reps, 'lapses', c.lapses, 'state', c.state, 'last_review', c.last_review),
          unlocked);
  return 'ok';
end;
$$;

-- Takes back an answer, only while it is still the card's latest one.
create function public.undo_review(p_id uuid) returns text
language plpgsql
set search_path = public
as $$
declare
  l public.review_logs;
  c public.cards;
begin
  select * into l from review_logs where id = p_id;
  if not found then return 'gone'; end if;
  select * into c from cards where id = l.card_id for update;
  if l.card_before is null or c.reps <> (l.card_before ->> 'reps')::integer + 1 then return 'stale'; end if;

  update cards set
    due = (l.card_before ->> 'due')::timestamptz,
    stability = (l.card_before ->> 'stability')::double precision,
    difficulty = (l.card_before ->> 'difficulty')::double precision,
    scheduled_days = (l.card_before ->> 'scheduled_days')::double precision,
    learning_steps = (l.card_before ->> 'learning_steps')::integer,
    reps = (l.card_before ->> 'reps')::integer,
    lapses = (l.card_before ->> 'lapses')::integer,
    state = (l.card_before ->> 'state')::smallint,
    last_review = (l.card_before ->> 'last_review')::timestamptz
  where id = c.id;
  if l.unlocked_production then
    delete from cards where item_id = c.item_id and direction = 'production' and reps = 0;
  end if;
  delete from review_logs where id = p_id;
  return 'ok';
end;
$$;

-- Saves a stretch of practice. It only ever grows, so late or repeated sends are harmless.
create function public.record_practice(
  p_id uuid, p_kind text, p_text_id uuid, p_started_at timestamptz, p_ended_at timestamptz,
  p_day date, p_seconds integer, p_points integer default 0, p_stats jsonb default '{}'::jsonb
) returns text
language plpgsql
set search_path = public
as $$
begin
  insert into study_sessions as s (id, kind, text_id, started_at, ended_at, day, seconds, points, stats)
  values (p_id, p_kind, (select id from texts where id = p_text_id), p_started_at, p_ended_at,
          p_day, p_seconds, p_points, p_stats)
  on conflict (id) do update set
    ended_at = greatest(s.ended_at, excluded.ended_at),
    seconds = greatest(s.seconds, excluded.seconds),
    points = greatest(s.points, excluded.points),
    stats = case when excluded.seconds >= s.seconds then excluded.stats else s.stats end;
  return 'ok';
end;
$$;

-- Creates or edits a text together with its sentences. Sentences that keep their
-- id keep their history; the ones missing from the list are deleted.
create function public.save_text(p_text jsonb, p_sentences jsonb) returns uuid
language plpgsql
set search_path = public
as $$
declare
  tid uuid := (p_text ->> 'id')::uuid;
  cid uuid := (p_text ->> 'collection_id')::uuid;
begin
  if coalesce(trim(p_text ->> 'title'), '') = '' then raise exception 'EMPTY_TITLE'; end if;
  if jsonb_array_length(p_sentences) = 0 then raise exception 'EMPTY_TEXT'; end if;

  insert into texts (id, collection_id, title, content, source_type, media_path, status, first_studied_at, position)
  values (tid, cid, trim(p_text ->> 'title'), p_text ->> 'content',
          coalesce(p_text ->> 'source_type', 'paste'), p_text ->> 'media_path',
          coalesce(p_text ->> 'status', 'new'), (p_text ->> 'first_studied_at')::timestamptz,
          (select coalesce(max(position) + 1, 0) from texts where collection_id = cid))
  on conflict (id) do update set title = excluded.title, content = excluded.content;

  delete from sentences where text_id = tid
     and id not in (select (r ->> 'id')::uuid from jsonb_array_elements(p_sentences) r);

  insert into sentences (id, text_id, position, paragraph, content, translation, reading,
                         audio_path, image_path, start_s, end_s, words)
  select (r ->> 'id')::uuid, tid, (n - 1)::integer, coalesce((r ->> 'paragraph')::integer, 0), r ->> 'content',
         r ->> 'translation', r ->> 'reading', r ->> 'audio_path', r ->> 'image_path',
         (r ->> 'start_s')::double precision, (r ->> 'end_s')::double precision, nullif(r -> 'words', 'null'::jsonb)
    from jsonb_array_elements(p_sentences) with ordinality as e(r, n)
  on conflict (id) do update set
    position = excluded.position, paragraph = excluded.paragraph, content = excluded.content,
    translation = excluded.translation, reading = excluded.reading, audio_path = excluded.audio_path,
    image_path = excluded.image_path, start_s = excluded.start_s, end_s = excluded.end_s, words = excluded.words;
  return tid;
end;
$$;

-- Adds chunks to a text, each with its first card. The ids come from the device,
-- so trying again after a lost answer creates nothing twice.
create function public.save_items(p_text_id uuid, p_items jsonb) returns setof public.items
language plpgsql
set search_path = public
as $$
declare
  first_position integer := (select coalesce(max(position) + 1, 0) from items where text_id = p_text_id);
begin
  insert into items (id, text_id, sentence_id, position, target, meaning, context, kind, reading)
  select (r ->> 'id')::uuid, p_text_id,
         (select s.id from sentences s where s.id = (r ->> 'sentence_id')::uuid and s.text_id = p_text_id),
         first_position + (n - 1)::integer, trim(r ->> 'target'), trim(r ->> 'meaning'),
         r ->> 'context', r ->> 'kind', r ->> 'reading'
    from jsonb_array_elements(p_items) with ordinality as e(r, n)
  on conflict (id) do nothing;

  insert into cards (item_id, direction)
  select i.id, 'recognition' from items i where i.id in (select (r ->> 'id')::uuid from jsonb_array_elements(p_items) r)
  on conflict (item_id, direction) do nothing;

  return query select * from items i
    where i.id in (select (r ->> 'id')::uuid from jsonb_array_elements(p_items) r) order by i.position;
end;
$$;

-- Marks a step of a text as done. The first one ("listen") unlocks its cards.
create function public.complete_step(p_text_id uuid, p_step text, p_score double precision, p_at timestamptz)
returns text
language plpgsql
set search_path = public
as $$
declare
  at_ timestamptz := least(p_at, now());
begin
  if not exists (select 1 from texts where id = p_text_id) then return 'gone'; end if;
  insert into text_steps as s (text_id, step, best_score, first_done_at, last_done_at)
  values (p_text_id, p_step, p_score, at_, at_)
  on conflict (user_id, text_id, step) do update set
    -- The same completion sent twice has the same time, so it counts once.
    times = s.times + case when excluded.last_done_at > s.last_done_at then 1 else 0 end,
    best_score = greatest(s.best_score, excluded.best_score),
    last_done_at = greatest(s.last_done_at, excluded.last_done_at);
  update texts set
    first_studied_at = coalesce(first_studied_at, at_),
    status = case when p_step = 'recite' then 'memorized' when status = 'new' then 'studied' else status end,
    memorized_at = case when p_step = 'recite' then coalesce(memorized_at, at_) else memorized_at end
  where id = p_text_id;
  return 'ok';
end;
$$;

-- Copies a catalog text into the learner's own texts, with its sentences and
-- cards. Asking twice returns the same copy.
create function public.start_catalog_text(p_catalog_text_id uuid, p_base text) returns uuid
language plpgsql
set search_path = public
as $$
declare
  ct public.catalog_texts;
  tid uuid;
begin
  select id into tid from texts where user_id = auth.uid() and catalog_text_id = p_catalog_text_id;
  if found then return tid; end if;
  select * into ct from catalog_texts where id = p_catalog_text_id;
  if not found then raise exception 'NOT_FOUND'; end if;

  insert into texts (title, content, source_type, catalog_text_id, level, path_position)
  values (ct.title,
          (select string_agg(content, ' ' order by position) from catalog_sentences where text_id = ct.id),
          'catalog', ct.id, ct.level, ct.position)
  on conflict on constraint texts_catalog_once do nothing
  returning id into tid;
  if tid is null then
    select id into tid from texts where user_id = auth.uid() and catalog_text_id = p_catalog_text_id;
    return tid;
  end if;

  insert into sentences (text_id, position, paragraph, content, translation, reading, audio_path, image_path, words)
  select tid, position, paragraph, content, translations ->> p_base, reading, audio_path, image_path, words
    from catalog_sentences where text_id = ct.id;

  with new_items as (
    insert into items (text_id, sentence_id, position, target, meaning, context, kind, reading, audio_path)
    select tid, s.id, ci.position, ci.target, coalesce(ci.meanings ->> p_base, ci.meanings ->> 'en', ''),
           cs.content, ci.kind, ci.reading, ci.audio_path
      from catalog_items ci
      left join catalog_sentences cs on cs.id = ci.sentence_id
      left join sentences s on s.text_id = tid and s.position = cs.position
     where ci.text_id = ct.id
    returning id
  )
  insert into cards (item_id, direction) select id, 'recognition' from new_items;
  return tid;
end;
$$;

-- New cards waiting to be learned, in the order their texts were studied.
create function public.next_new_cards(p_limit integer) returns setof public.cards
language sql stable
set search_path = public
as $$
  select c.* from cards c
    join items i on i.id = c.item_id
    join texts t on t.id = i.text_id
   where c.state = 0 and not c.suspended and t.first_studied_at is not null
   order by t.first_studied_at, c.direction desc, i.position, c.created_at, c.id  -- recognition first
   limit greatest(p_limit, 0);
$$;

-- Practice per local day, oldest first: the source of the streak and the weekly goal.
-- One JSON value, so the API's row limit never cuts it short.
create function public.practice_days(p_from date default null) returns jsonb
language sql stable
set search_path = public
as $$
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'seconds', seconds, 'points', points) order by day), '[]'::jsonb)
    from (select day, sum(seconds)::integer as seconds, sum(points)::integer as points
            from study_sessions where p_from is null or day >= p_from group by day) d;
$$;

-- Every number on the progress page and in the coach's report, counted in the
-- database (the API returns at most 1000 rows) and in the learner's time zone.
create function public.learning_stats(p_tz text, p_days integer default 30) returns jsonb
language sql stable
set search_path = public
as $$
  with today as (select (now() at time zone p_tz)::date as d),
  logs as (
    select l.rating, l.state, coalesce(l.duration_ms, 0) as ms, (l.reviewed_at at time zone p_tz)::date as day,
           coalesce(i.mnemonic, '') <> '' as has_mnemonic
      from review_logs l join cards c on c.id = l.card_id join items i on i.id = c.item_id, today
     where (l.reviewed_at at time zone p_tz)::date > today.d - p_days
  ),
  per_day as (
    select g::date as day, count(l.day) as n
      from today, generate_series(today.d - p_days + 1, today.d, interval '1 day') g
      left join logs l on l.day = g::date
     group by g
  ),
  leeches as (
    select c.lapses, i.target, i.meaning, coalesce(i.mnemonic, '') <> '' as has_mnemonic
      from cards c join items i on i.id = c.item_id where c.lapses >= 4
  )
  select jsonb_build_object(
    'cards', (select jsonb_build_object(
        'total', count(*), 'new', count(*) filter (where state = 0),
        'learning', count(*) filter (where state in (1, 3)), 'review', count(*) filter (where state = 2),
        'mature', count(*) filter (where state = 2 and stability >= 21),
        'leeches', count(*) filter (where lapses >= 4)) from cards),
    'reviews', (select jsonb_build_object(
        'total', count(*), 'ms', coalesce(sum(ms), 0),
        'graded', count(*) filter (where state = 2), 'recalled', count(*) filter (where state = 2 and rating > 1),
        'graded_mnemonic', count(*) filter (where state = 2 and has_mnemonic),
        'recalled_mnemonic', count(*) filter (where state = 2 and rating > 1 and has_mnemonic)) from logs),
    'per_day', (select jsonb_agg(jsonb_build_object('day', day, 'count', n) order by day) from per_day),
    'texts', (select jsonb_build_object(
        'total', count(*), 'studied', count(*) filter (where status <> 'new'),
        'memorized', count(*) filter (where status = 'memorized')) from texts),
    'writings', (select count(*) from writings, today where (created_at at time zone p_tz)::date > today.d - p_days),
    'sessions', (select count(*) from study_sessions, today where day > today.d - p_days and seconds >= 60),
    'seconds', (select coalesce(sum(seconds), 0) from study_sessions, today where day > today.d - p_days),
    'leeches', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select * from leeches order by lapses desc, target limit 10) x)
  );
$$;

-- Nothing here is for visitors who haven't signed in.
do $$
declare f text;
begin
  foreach f in array array[
    'record_review(uuid,uuid,integer,smallint,jsonb,integer,timestamptz,boolean)', 'undo_review(uuid)',
    'record_practice(uuid,text,uuid,timestamptz,timestamptz,date,integer,integer,jsonb)', 'save_text(jsonb,jsonb)', 'save_items(uuid,jsonb)',
    'complete_step(uuid,text,double precision,timestamptz)', 'start_catalog_text(uuid,text)',
    'next_new_cards(integer)', 'practice_days(date)', 'learning_stats(text,integer)']
  loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
end $$;

-- ───────────────────────── storage ─────────────────────────

-- Pictures and voices of the catalog: the same for everyone, so they are public
-- and the browser can cache them. Only the service role can write here.
insert into storage.buckets (id, name, public, file_size_limit)
values ('catalog', 'catalog', true, 10485760)
on conflict (id) do nothing;
