-- Phase 4: what we ask when someone arrives.

-- Why they are learning. The coach and the writing ideas use it.
alter table public.profiles add column reason text
  check (reason in ('live', 'people', 'travel', 'work', 'culture', 'fun'));

-- Languages with a path ready to follow, and how long it is.
create function public.path_languages() returns table (language text, texts integer)
language sql stable
set search_path = public
as $$ select language, count(*)::integer from catalog_texts group by language $$;
revoke execute on function public.path_languages() from public, anon;
grant execute on function public.path_languages() to authenticated;
