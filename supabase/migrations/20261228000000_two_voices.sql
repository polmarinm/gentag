-- Everything in the catalog is read by two voices, so that nobody learns a word
-- from the mistake of one. Your own texts have the first one only.

alter table public.catalog_sentences add column audio_path_2 text, add column words_2 jsonb;
alter table public.catalog_items add column audio_path_2 text;
alter table public.sentences add column audio_path_2 text, add column words_2 jsonb;
alter table public.items add column audio_path_2 text;

-- As before, with the second voice.
create or replace function public.start_catalog_text(p_catalog_text_id uuid, p_base text) returns uuid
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

  insert into sentences (text_id, position, paragraph, content, translation, reading, image_path, emoji,
                         audio_path, words, audio_path_2, words_2)
  select tid, position, paragraph, content, coalesce(translations ->> p_base, translations ->> 'en'), reading,
         image_path, emoji, audio_path, words, audio_path_2, words_2
    from catalog_sentences where text_id = ct.id;

  with new_items as (
    insert into items (text_id, sentence_id, position, target, meaning, context, kind, reading, audio_path, audio_path_2)
    select tid, s.id, ci.position, ci.target, coalesce(ci.meanings ->> p_base, ci.meanings ->> 'en', ''),
           cs.content, ci.kind, ci.reading, ci.audio_path, ci.audio_path_2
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

-- As before, with the second voice.
create or replace function public.save_text(p_text jsonb, p_sentences jsonb) returns uuid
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

  insert into sentences (id, text_id, position, paragraph, content, translation, reading, image_path, start_s, end_s,
                         audio_path, words, audio_path_2, words_2)
  select (r ->> 'id')::uuid, tid, (n - 1)::integer, coalesce((r ->> 'paragraph')::integer, 0), r ->> 'content',
         r ->> 'translation', r ->> 'reading', r ->> 'image_path',
         (r ->> 'start_s')::double precision, (r ->> 'end_s')::double precision,
         r ->> 'audio_path', nullif(r -> 'words', 'null'::jsonb), r ->> 'audio_path_2', nullif(r -> 'words_2', 'null'::jsonb)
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

-- Learners study copies. When the catalog is recorded again, theirs must sound
-- like it too, except what they have rewritten or recorded themselves.
create function public.refresh_voices(p_language text) returns integer
language plpgsql
set search_path = public
as $$
declare
  n integer;
  total integer;
begin
  update sentences s
     set audio_path = cs.audio_path, words = cs.words, audio_path_2 = cs.audio_path_2, words_2 = cs.words_2
    from texts t
    join catalog_texts ct on ct.id = t.catalog_text_id
    join catalog_sentences cs on cs.text_id = ct.id
   where s.text_id = t.id and cs.position = s.position and cs.content = s.content and ct.language = p_language
     and coalesce(s.audio_path, 'catalog/') like 'catalog/%'
     and (s.audio_path, s.audio_path_2, s.words, s.words_2) is distinct from (cs.audio_path, cs.audio_path_2, cs.words, cs.words_2);
  get diagnostics total = row_count;

  update items i
     set audio_path = ci.audio_path, audio_path_2 = ci.audio_path_2
    from texts t
    join catalog_texts ct on ct.id = t.catalog_text_id
    join catalog_items ci on ci.text_id = ct.id
   where i.text_id = t.id and ci.target = i.target and ct.language = p_language
     and coalesce(i.audio_path, 'catalog/') like 'catalog/%'
     and (i.audio_path, i.audio_path_2) is distinct from (ci.audio_path, ci.audio_path_2);
  get diagnostics n = row_count;
  return total + n;
end;
$$;
revoke execute on function public.refresh_voices(text) from public, anon, authenticated;
grant execute on function public.refresh_voices(text) to service_role;
