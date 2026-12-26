-- Phase 2 of docs/PLAN.md: phrases have no picture, so they carry an emoji, and
-- whoever studies from a language without translations sees the English ones.

alter table public.catalog_texts add column emoji text;
alter table public.catalog_sentences add column emoji text;
alter table public.sentences add column emoji text;

-- As before, with the emoji and with English when the learner's language is missing.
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

  insert into sentences (text_id, position, paragraph, content, translation, reading, audio_path, image_path, emoji, words)
  select tid, position, paragraph, content, coalesce(translations ->> p_base, translations ->> 'en'), reading,
         audio_path, image_path, emoji, words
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
