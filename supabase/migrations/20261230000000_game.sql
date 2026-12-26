-- Phase 5: the game. Nothing about it is stored: points, levels, quests and
-- medals come from what was practised, so they can't get out of step with it.

-- Each day, with what was done in it. Answering "I forgot" is worth the same as
-- "easy", and no answer is worth more than the seconds it took: leaving the app
-- open gives nothing, and neither does tapping through without looking.
drop function public.practice_days(date);
create function public.practice_days(p_from date default null) returns jsonb
language sql stable
set search_path = public
as $$
  with rows as (
    select day, kind, seconds,
           coalesce((stats ->> 'reviews')::integer, 0) as cards,
           coalesce((stats ->> 'of')::integer, 0) as done,
           -- Meeting a sentence for the first time is not getting it right.
           case when kind = 'listen' then 0 else coalesce((stats ->> 'right')::integer, 0) end as right_first,
           coalesce((stats ->> 'steps')::integer, 0) as steps,
           coalesce((stats ->> 'perfect')::integer, 0) as perfect,
           coalesce((stats ->> 'words')::integer, 0) as words
      from study_sessions where p_from is null or day >= p_from
  ), days as (
    select day, sum(seconds)::integer as seconds,
           sum(least(seconds, 2 * cards + done + right_first + words) + 10 * steps)::integer as points,
           sum(cards + done)::integer as answers, sum(right_first)::integer as right_first,
           sum(steps)::integer as steps, sum(perfect)::integer as perfect, sum(words)::integer as words,
           count(distinct kind) filter (where seconds >= 20)::integer as kinds
      from rows group by day
  )
  select coalesce(jsonb_agg(jsonb_build_object('day', day, 'seconds', seconds, 'points', points, 'answers', answers,
           'right', right_first, 'steps', steps, 'perfect', perfect, 'words', words, 'kinds', kinds) order by day), '[]'::jsonb)
    from days;
$$;

-- What the days don't tell. A word counts once it was going to last three weeks,
-- even if it slips later: nobody takes a medal away.
create function public.game_totals() returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'solid', (select count(distinct card_id) from review_logs where rating > 1 and stability >= 21),
    'by_heart', (select count(*) from texts where status = 'memorized'),
    'own_texts', (select count(*) from texts where catalog_text_id is null));
$$;

revoke execute on function public.practice_days(date), public.game_totals() from public, anon;
grant execute on function public.practice_days(date), public.game_totals() to authenticated;

-- Steps finished before they were counted.
update public.study_sessions s set stats = s.stats || '{"steps": 1}'
 where not s.stats ? 'steps' and s.id in (
   select distinct on (t.user_id, t.text_id, t.step) p.id
     from public.text_steps t
     join public.study_sessions p on p.text_id = t.text_id and p.user_id = t.user_id
      and p.kind = case t.step when 'produce' then 'dictation' else t.step end
    order by t.user_id, t.text_id, t.step, p.seconds desc);

-- Nobody needs this column any more.
alter table public.study_sessions drop column points;
drop function public.record_practice(uuid, text, uuid, timestamptz, timestamptz, date, integer, integer, jsonb);
create function public.record_practice(
  p_id uuid, p_kind text, p_text_id uuid, p_started_at timestamptz, p_ended_at timestamptz,
  p_day date, p_seconds integer, p_stats jsonb default '{}'::jsonb
) returns text
language plpgsql
set search_path = public
as $$
begin
  insert into study_sessions as s (id, kind, text_id, started_at, ended_at, day, seconds, stats)
  values (p_id, p_kind, (select id from texts where id = p_text_id), p_started_at, p_ended_at, p_day, p_seconds, p_stats)
  on conflict (id) do update set
    ended_at = greatest(s.ended_at, excluded.ended_at),
    seconds = greatest(s.seconds, excluded.seconds),
    stats = case when excluded.seconds >= s.seconds then excluded.stats else s.stats end;
  return 'ok';
end;
$$;
revoke execute on function public.record_practice(uuid, text, uuid, timestamptz, timestamptz, date, integer, jsonb) from public, anon;
grant execute on function public.record_practice(uuid, text, uuid, timestamptz, timestamptz, date, integer, jsonb) to authenticated;
