-- What Pol asked for after using it: no reminders, longer weekly goals, and three
-- rings a day that come from that goal.

-- ───────────────────────── no more reminders ─────────────────────────

select cron.unschedule(jobname) from cron.job where jobname in ('gentag-reminders', 'gentag-tidy');
drop function public.send_reminders();
drop function public.take_reminders(timestamptz);
drop function public.set_reminders(text, text);
drop function public.save_device(text, text, text);
drop table public.push_devices;
drop table public.reminders;
delete from vault.secrets where name in ('gentag_url', 'gentag_remind_secret');

-- ───────────────────────── the goal of each day ─────────────────────────

-- The rings of a day are judged by the goal there was that day: aiming higher
-- today must not take away what was won before. Each goal, with its first day.
alter table public.profiles add column goal_history jsonb not null default '{}';

create function public.keep_goal() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.goal_history := old.goal_history;
  if new.weekly_goal_minutes is distinct from old.weekly_goal_minutes then
    if new.goal_history = '{}' then
      new.goal_history := jsonb_build_object('0001-01-01', old.weekly_goal_minutes);
    end if;
    new.goal_history := new.goal_history || jsonb_build_object(current_date::text, new.weekly_goal_minutes);
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_goal() from public, anon, authenticated;
create trigger profiles_keep_goal before update on public.profiles
  for each row execute function public.keep_goal();

-- The three to choose from are now 1 h 30, 3 h 30 and 7 h: each old one moves to the nearest.
update public.profiles set weekly_goal_minutes = case weekly_goal_minutes when 45 then 90 else 210 end
 where weekly_goal_minutes in (45, 150);
