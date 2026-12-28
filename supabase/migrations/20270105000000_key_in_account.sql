-- The OpenRouter key goes with the account: connected once, it works on every
-- phone, computer and browser. It is kept encrypted, like the ones that come with
-- an invitation, and only its owner can ask for it.

create table public.ai_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  secret uuid not null
);
alter table public.ai_keys enable row level security;
-- Nobody reads or writes it directly: only through the two functions below.
revoke all on public.ai_keys from public, anon, authenticated;

create function public.my_ai_key() returns text
language sql stable security definer
set search_path = public
as $$
  select s.decrypted_secret
    from public.ai_keys k join vault.decrypted_secrets s on s.id = k.secret
   where k.user_id = auth.uid();
$$;

-- Without a key, it forgets the one there was.
create function public.save_ai_key(p_key text) returns void
language plpgsql security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  v_key text := nullif(trim(p_key), '');
begin
  if uid is null then raise exception 'NOT_SIGNED_IN'; end if;
  if length(v_key) > 300 then raise exception 'NOT_A_KEY'; end if;
  -- One at a time: two devices at once must not leave a secret behind.
  perform 1 from public.profiles where id = uid for update;
  delete from public.ai_keys where user_id = uid;
  if v_key is not null then
    insert into public.ai_keys (user_id, secret)
    values (uid, vault.create_secret(v_key, 'ai key ' || uid, 'OpenRouter key of a learner'));
  end if;
end;
$$;

create function public.forget_ai_key() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  delete from vault.secrets where id = old.secret;
  return old;
end;
$$;
create trigger ai_keys_forget after delete on public.ai_keys
  for each row execute function public.forget_ai_key();

revoke execute on function public.my_ai_key(), public.save_ai_key(text), public.forget_ai_key() from public, anon, authenticated;
grant execute on function public.my_ai_key(), public.save_ai_key(text) to authenticated;
