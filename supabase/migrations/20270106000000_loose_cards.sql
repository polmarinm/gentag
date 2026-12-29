-- A card can come from nowhere: a word you heard in the street. It has no text to
-- wait for, and you wrote it yourself, so it goes before the ones of the texts.
create or replace function next_new_cards(p_limit integer)
returns setof cards
language sql stable
set search_path = public
as $$
  select c.* from cards c
    join items i on i.id = c.item_id
    left join texts t on t.id = i.text_id
   where c.state = 0 and not c.suspended and (i.text_id is null or t.first_studied_at is not null)
   order by i.text_id is not null, t.first_studied_at, c.direction desc, i.position, c.created_at, c.id  -- recognition first
   limit greatest(p_limit, 0);
$$;
