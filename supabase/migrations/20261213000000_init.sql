-- Gentag v1 schema. Every user-owned table is protected by RLS: rows are only
-- visible to and writable by their owner (user_id = auth.uid()).

-- ───────────────────────── profiles & invites ─────────────────────────

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  base_language text,            -- e.g. "Spanish": card fronts, explanations
  target_language text,          -- e.g. "Norwegian"
  is_owner boolean not null default false,
  settings jsonb not null default '{}'::jsonb,
  last_coach_checkin_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.invite_codes (
  code text primary key,
  uses_left integer not null default 1 check (uses_left >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- On sign-up: the first user of an instance becomes the owner; everyone after
-- must provide a valid invite code in the sign-up metadata ("invite_code").
-- Raising here aborts the sign-up.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  is_first boolean;
  code_in text := new.raw_user_meta_data ->> 'invite_code';
begin
  select not exists (select 1 from public.profiles) into is_first;

  if not is_first then
    update public.invite_codes
       set uses_left = uses_left - 1
     where code = code_in and uses_left > 0;
    if not found then
      raise exception 'INVALID_INVITE_CODE';
    end if;
  end if;

  insert into public.profiles (id, display_name, is_owner)
  values (new.id, new.raw_user_meta_data ->> 'display_name', is_first);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may update their own profile, but never promote themselves to owner.
create or replace function public.protect_owner_flag()
returns trigger
language plpgsql
as $$
begin
  if new.is_owner is distinct from old.is_owner and current_user = 'authenticated' then
    raise exception 'is_owner cannot be changed';
  end if;
  return new;
end;
$$;

create trigger profiles_protect_owner
  before update on public.profiles
  for each row execute function public.protect_owner_flag();

create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select is_owner from public.profiles where id = auth.uid()), false);
$$;

alter table public.profiles enable row level security;
create policy "own profile: read" on public.profiles for select using (id = auth.uid());
create policy "own profile: update" on public.profiles for update using (id = auth.uid()) with check (id = auth.uid());

alter table public.invite_codes enable row level security;
create policy "owner manages invites" on public.invite_codes
  for all using (public.is_owner()) with check (public.is_owner());

-- ───────────────────────── content ─────────────────────────

create table public.collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null,
  description text,
  kind text not null default 'normal' check (kind in ('normal', 'writing')),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create table public.texts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  collection_id uuid not null references public.collections (id) on delete cascade,
  title text not null,
  position integer not null default 0,
  content text not null default '',
  source_type text not null default 'paste' check (source_type in ('paste', 'photo', 'video', 'writing')),
  media_path text,               -- uploaded photo or video
  audio_path text,               -- generated TTS of the whole text
  segments jsonb,                -- [{start, end, text}] from Whisper (videos)
  translation text,              -- cached full translation into base language
  segment_translations jsonb,    -- [string] aligned with segments
  notes text,                    -- your own pronunciation / study notes
  status text not null default 'new' check (status in ('new', 'studied', 'memorized')),
  first_studied_at timestamptz,
  memorized_at timestamptz,
  created_at timestamptz not null default now()
);
create index texts_collection_idx on public.texts (collection_id, position);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text_id uuid references public.texts (id) on delete cascade,
  target text not null,          -- the chunk in the target language
  meaning text not null,         -- meaning in the base language
  context text,                  -- the sentence it came from
  kind text,                     -- word | phrase | clause
  mnemonic text,                 -- written by the user
  mnemonic_image_path text,
  image_path text,               -- meaning image
  audio_path text,
  created_at timestamptz not null default now()
);
create index items_text_idx on public.items (text_id);

-- FSRS card state (mirrors ts-fsrs Card).
create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  item_id uuid not null references public.items (id) on delete cascade,
  direction text not null check (direction in ('recognition', 'production')),
  due timestamptz not null default now(),
  stability double precision not null default 0,
  difficulty double precision not null default 0,
  elapsed_days double precision not null default 0,
  scheduled_days double precision not null default 0,
  learning_steps integer not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  state smallint not null default 0,   -- 0 New, 1 Learning, 2 Review, 3 Relearning
  last_review timestamptz,
  suspended boolean not null default false,
  created_at timestamptz not null default now(),
  unique (item_id, direction)
);
create index cards_due_idx on public.cards (user_id, due);

create table public.review_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  card_id uuid not null references public.cards (id) on delete cascade,
  rating smallint not null,            -- 1 Again, 2 Hard, 3 Good, 4 Easy
  state smallint not null,             -- state BEFORE this review
  stability double precision,
  difficulty double precision,
  scheduled_days double precision,
  duration_ms integer,
  reviewed_at timestamptz not null default now()
);
create index review_logs_user_idx on public.review_logs (user_id, reviewed_at);

create table public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('review', 'text', 'writing', 'recite')),
  text_id uuid references public.texts (id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  stats jsonb not null default '{}'::jsonb
);
create index study_sessions_user_idx on public.study_sessions (user_id, started_at);

create table public.recitations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  text_id uuid not null references public.texts (id) on delete cascade,
  transcript text not null,
  accuracy double precision not null,
  diff jsonb not null,
  created_at timestamptz not null default now()
);

create table public.writings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  prompt text,
  original text not null,
  corrected text,
  feedback jsonb,                      -- {mistakes: [...], chunks: [...]}
  text_id uuid references public.texts (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.coach_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  kind text not null default 'chat' check (kind in ('chat', 'checkin')),
  proposals jsonb,                     -- [{key, value, reason, status}]
  created_at timestamptz not null default now()
);

-- RLS: owner-only access on every content table.
do $$
declare t text;
begin
  foreach t in array array['collections','texts','items','cards','review_logs',
                           'study_sessions','recitations','writings','coach_messages']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format(
      'create policy "own rows" on public.%I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- ───────────────────────── storage ─────────────────────────

insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', false, 52428800)
on conflict (id) do nothing;

create policy "own media: read" on storage.objects for select
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media: insert" on storage.objects for insert
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media: update" on storage.objects for update
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "own media: delete" on storage.objects for delete
  using (bucket_id = 'media' and (storage.foldername(name))[1] = auth.uid()::text);
