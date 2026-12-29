-- A long text of yours is learned in lessons of a few sentences, the easiest first.
-- Which sentences make a lesson is decided when it starts, with what you know by
-- then: `lesson` is the one each was given. Gentag's own texts have none, and short
-- ones neither: they are learned whole.
alter table public.sentences
  add column lesson integer check (lesson > 0),
  -- When it was first practised. Its cards wait for it.
  add column studied_at timestamptz;

update public.sentences s set studied_at = t.first_studied_at
  from public.texts t where t.id = s.text_id and t.first_studied_at is not null;

-- Lesson 0 is the text as a whole, which is always there too.
alter table public.text_steps add column lesson integer not null default 0 check (lesson >= 0);
alter table public.text_steps drop constraint text_steps_pkey;
alter table public.text_steps add primary key (user_id, text_id, lesson, step);

-- As before, and with its lesson. Whoever still has the app as it was sends none.
drop function public.complete_step(uuid, text, double precision, timestamptz);
create function public.complete_step(p_text_id uuid, p_step text, p_score double precision, p_at timestamptz, p_lesson integer default 0)
returns text
language plpgsql
set search_path = public
as $$
declare
  at_ timestamptz := least(p_at, now());
begin
  if not exists (select 1 from texts where id = p_text_id) then return 'gone'; end if;
  insert into text_steps as s (text_id, lesson, step, best_score, first_done_at, last_done_at)
  values (p_text_id, p_lesson, p_step, p_score, at_, at_)
  on conflict (user_id, text_id, lesson, step) do update set
    -- The same completion sent twice has the same time, so it counts once.
    times = s.times + case when excluded.last_done_at > s.last_done_at then 1 else 0 end,
    best_score = greatest(s.best_score, excluded.best_score),
    last_done_at = greatest(s.last_done_at, excluded.last_done_at);
  update sentences set studied_at = at_
   where text_id = p_text_id and studied_at is null and (p_lesson = 0 or lesson = p_lesson);
  update texts set
    first_studied_at = coalesce(first_studied_at, at_),
    status = case when p_step = 'recite' and p_lesson = 0 then 'memorized' when status = 'new' then 'studied' else status end,
    memorized_at = case when p_step = 'recite' and p_lesson = 0 then coalesce(memorized_at, at_) else memorized_at end
  where id = p_text_id;
  return 'ok';
end;
$$;
revoke execute on function public.complete_step(uuid, text, double precision, timestamptz, integer) from public, anon;
grant execute on function public.complete_step(uuid, text, double precision, timestamptz, integer) to authenticated, service_role;

-- As before, but the cards of a sentence wait until it has been practised.
create or replace function next_new_cards(p_limit integer)
returns setof cards
language sql stable
set search_path = public
as $$
  select c.* from cards c
    join items i on i.id = c.item_id
    left join texts t on t.id = i.text_id
    left join sentences s on s.id = i.sentence_id
   where c.state = 0 and not c.suspended
     and (i.text_id is null or case when s.id is null then t.first_studied_at else s.studied_at end is not null)
   order by i.text_id is not null, coalesce(s.studied_at, t.first_studied_at), c.direction desc, i.position, c.created_at, c.id  -- recognition first
   limit greatest(p_limit, 0);
$$;

-- Everything you have read in a lesson, and the words you have answered: to tell
-- which sentences of a new text you are closest to understanding.
create function public.words_met() returns text
language sql stable
set search_path = public
as $$
  select concat_ws(' ',
    (select string_agg(content, ' ') from sentences where studied_at is not null),
    (select string_agg(i.target, ' ') from items i where exists (select 1 from cards c where c.item_id = i.id and c.state > 0)));
$$;
revoke execute on function public.words_met() from public, anon;
grant execute on function public.words_met() to authenticated;

-- As before. A line added to a text already studied as a whole counts as studied: no
-- lesson is going to ask for it. In one that goes by lessons, it waits for its own.
create or replace function public.save_text(p_text jsonb, p_sentences jsonb) returns uuid
language plpgsql
set search_path = public
as $$
declare
  tid uuid := (p_text ->> 'id')::uuid;
  cid uuid := (p_text ->> 'collection_id')::uuid;
  seen timestamptz;
begin
  if coalesce(trim(p_text ->> 'title'), '') = '' then raise exception 'EMPTY_TITLE'; end if;
  if jsonb_array_length(p_sentences) = 0 then raise exception 'EMPTY_TEXT'; end if;

  insert into texts (id, collection_id, title, content, source_type, media_path, status, first_studied_at, position)
  values (tid, cid, trim(p_text ->> 'title'), p_text ->> 'content',
          coalesce(p_text ->> 'source_type', 'paste'), p_text ->> 'media_path',
          coalesce(p_text ->> 'status', 'new'), (p_text ->> 'first_studied_at')::timestamptz,
          (select coalesce(max(position) + 1, 0) from texts where collection_id = cid))
  on conflict (id) do update set title = excluded.title, content = excluded.content;

  select first_studied_at into seen from texts
   where id = tid and not exists (select 1 from sentences where text_id = tid and lesson is not null);

  delete from sentences where text_id = tid
     and id not in (select (r ->> 'id')::uuid from jsonb_array_elements(p_sentences) r);

  insert into sentences (id, text_id, position, paragraph, content, translation, reading, image_path, start_s, end_s,
                         audio_path, words, audio_path_2, words_2, studied_at)
  select (r ->> 'id')::uuid, tid, (n - 1)::integer, coalesce((r ->> 'paragraph')::integer, 0), r ->> 'content',
         r ->> 'translation', r ->> 'reading', r ->> 'image_path',
         (r ->> 'start_s')::double precision, (r ->> 'end_s')::double precision,
         r ->> 'audio_path', nullif(r -> 'words', 'null'::jsonb), r ->> 'audio_path_2', nullif(r -> 'words_2', 'null'::jsonb), seen
    from jsonb_array_elements(p_sentences) with ordinality as e(r, n)
  on conflict (id) do update set
    position = excluded.position, paragraph = excluded.paragraph, content = excluded.content,
    translation = excluded.translation, reading = excluded.reading, image_path = excluded.image_path,
    start_s = excluded.start_s, end_s = excluded.end_s,
    audio_path = excluded.audio_path, words = excluded.words,
    audio_path_2 = excluded.audio_path_2, words_2 = excluded.words_2;
  return tid;
end;
$$;
