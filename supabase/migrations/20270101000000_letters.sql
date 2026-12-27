-- Learning to read: the texts that teach the letters of a language.
alter table catalog_texts
  drop constraint catalog_texts_kind_check,
  add constraint catalog_texts_kind_check check (kind in ('story', 'phrases', 'letters'));
