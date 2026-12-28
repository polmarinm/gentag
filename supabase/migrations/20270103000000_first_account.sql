-- Whoever signed up before the tables existed has an account but no profile, and
-- the app sends them back to the door. If nobody has a profile yet, the first one
-- to arrive gets theirs, and owns the site, as they would have if signing up now.
insert into public.profiles (id, display_name, is_owner)
select id, raw_user_meta_data ->> 'display_name', true
from auth.users
where not exists (select 1 from public.profiles)
order by created_at
limit 1;
