-- Parlor: Digital Game Room Platform
-- Initial schema, RLS policies, triggers, and Realtime setup.
-- Run this migration in your Supabase SQL Editor or via `supabase db push`.

create extension if not exists "pgcrypto";

-- ============================================================
-- 1. PROFILES
-- ============================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null,
  display_name text not null,
  avatar_url text,
  avatar_color text not null default '#047857',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_username_idx on public.profiles (lower(username));

alter table public.profiles enable row level security;

create policy "Profiles are viewable by everyone"
  on public.profiles for select
  using (true);

create policy "Users can update their own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "Users can insert their own profile"
  on public.profiles for insert
  with check (auth.uid() = id);

-- Auto-create profile when a user signs up
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_name text;
  base_username text;
  candidate text;
  suffix int := 0;
  colors text[] := array['#b45309','#047857','#1d4ed8','#9f1239','#6d28d9','#0f766e','#c2410c','#334155'];
begin
  raw_name := coalesce(
    new.raw_user_meta_data->>'username',
    new.raw_user_meta_data->>'display_name',
    split_part(coalesce(new.email, 'player'), '@', 1)
  );
  base_username := regexp_replace(lower(raw_name), '[^a-z0-9_]+', '', 'g');
  if length(base_username) < 3 then
    base_username := 'player';
  end if;
  base_username := left(base_username, 18);
  candidate := base_username;

  while exists (select 1 from public.profiles where lower(username) = lower(candidate)) loop
    suffix := suffix + 1;
    candidate := base_username || '_' || floor(random() * 9000 + 1000)::text;
    if suffix > 20 then
      candidate := 'p_' || left(replace(new.id::text, '-', ''), 10);
      exit;
    end if;
  end loop;

  insert into public.profiles (id, username, display_name, avatar_color)
  values (
    new.id,
    candidate,
    coalesce(nullif(new.raw_user_meta_data->>'display_name', ''), candidate),
    colors[1 + (abs(hashtext(new.id::text)) % array_length(colors, 1))]
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- ============================================================
-- 2. ROOMS (public metadata; never holds secret cards/state)
-- ============================================================
create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  game_slug text not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  visibility text not null check (visibility in ('private', 'public')) default 'private',
  status text not null check (status in ('waiting', 'playing', 'finished', 'abandoned')) default 'waiting',
  config jsonb not null default '{}'::jsonb,
  max_players int not null check (max_players between 1 and 8),
  version int not null default 0,
  last_activity_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists rooms_status_vis_idx on public.rooms (status, visibility, game_slug);
create index if not exists rooms_code_idx on public.rooms (upper(code));

-- ============================================================
-- 3. ROOM PLAYERS
-- ============================================================
create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  seat_index int not null,
  user_id uuid references public.profiles(id) on delete set null,
  is_ai boolean not null default false,
  ai_difficulty text check (ai_difficulty in ('easy', 'medium', 'hard')),
  display_name text not null,
  avatar_url text,
  avatar_color text not null default '#334155',
  status text not null check (status in ('connected', 'disconnected', 'left')) default 'connected',
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  unique (room_id, seat_index)
);

create unique index if not exists room_players_unique_user_per_room
  on public.room_players (room_id, user_id)
  where user_id is not null;

create index if not exists room_players_room_idx on public.room_players (room_id);
create index if not exists room_players_user_idx on public.room_players (user_id);

-- Helper to avoid RLS recursion
create or replace function public.is_room_member(target_room uuid, target_user uuid)
returns boolean
language sql
security definer
stable
set search_path = public
as $$
  select exists (
    select 1 from public.room_players
    where room_id = target_room and user_id = target_user and status <> 'left'
  );
$$;

alter table public.rooms enable row level security;

create policy "Waiting public rooms or member rooms are readable"
  on public.rooms for select
  using (
    (visibility = 'public' and status = 'waiting')
    or host_id = auth.uid()
    or public.is_room_member(id, auth.uid())
  );

alter table public.room_players enable row level security;

create policy "Room players readable by room members or public waiting lobbies"
  on public.room_players for select
  using (
    public.is_room_member(room_id, auth.uid())
    or exists (
      select 1 from public.rooms r
      where r.id = room_id and r.visibility = 'public' and r.status = 'waiting'
    )
  );

-- ============================================================
-- 4. ROOM STATES (STRICTLY SERVER-ONLY, NO CLIENT POLICIES)
-- ============================================================
create table if not exists public.room_states (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  state jsonb not null,
  event_log jsonb not null default '[]'::jsonb,
  version int not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.room_states enable row level security;
-- Intentionally NO select/insert/update/delete policies for anon or authenticated.
-- Only Next.js Route Handlers using SUPABASE_SERVICE_ROLE_KEY may access this table.

-- ============================================================
-- 5. ROOM MESSAGES (CHAT)
-- ============================================================
create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  sender_name text not null,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists room_messages_room_idx on public.room_messages (room_id, created_at);

alter table public.room_messages enable row level security;

create policy "Room members can read chat messages"
  on public.room_messages for select
  using (public.is_room_member(room_id, auth.uid()));

create policy "Room members can send chat messages"
  on public.room_messages for insert
  with check (
    auth.uid() = user_id
    and public.is_room_member(room_id, auth.uid())
  );

-- ============================================================
-- 6. GAME HISTORY & PLAYER STATS
-- ============================================================
create table if not exists public.game_history (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references public.rooms(id) on delete set null,
  game_slug text not null,
  mode text not null check (mode in ('single', 'local', 'private', 'public')),
  winner_ids uuid[] not null default '{}',
  participant_ids uuid[] not null default '{}',
  participants jsonb not null default '[]'::jsonb,
  scores jsonb not null default '{}'::jsonb,
  is_draw boolean not null default false,
  summary text not null default '',
  duration_seconds int not null default 0,
  finished_at timestamptz not null default now()
);

create index if not exists game_history_participants_idx on public.game_history using gin (participant_ids);
create index if not exists game_history_finished_idx on public.game_history (finished_at desc);

alter table public.game_history enable row level security;

create policy "Users can view their own game history"
  on public.game_history for select
  using (auth.uid() = any(participant_ids));

create table if not exists public.player_stats (
  user_id uuid not null references public.profiles(id) on delete cascade,
  game_slug text not null,
  games_played int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  draws int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, game_slug)
);

alter table public.player_stats enable row level security;

create policy "Player stats are viewable by everyone"
  on public.player_stats for select
  using (true);

-- Atomic RPC for incrementing player stats (called via service_role)
create or replace function public.increment_player_stat(
  p_user_id uuid,
  p_game_slug text,
  p_win int,
  p_loss int,
  p_draw int
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.player_stats (user_id, game_slug, games_played, wins, losses, draws, updated_at)
  values (p_user_id, p_game_slug, 1, p_win, p_loss, p_draw, now())
  on conflict (user_id, game_slug) do update set
    games_played = public.player_stats.games_played + 1,
    wins = public.player_stats.wins + excluded.wins,
    losses = public.player_stats.losses + excluded.losses,
    draws = public.player_stats.draws + excluded.draws,
    updated_at = now();
end;
$$;

-- ============================================================
-- 7. FRIENDSHIPS
-- ============================================================
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null check (status in ('pending', 'accepted', 'declined')) default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

create unique index if not exists friendships_pair_idx
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.friendships enable row level security;

create policy "Users can view their own friendships"
  on public.friendships for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

create policy "Users can send friend requests"
  on public.friendships for insert
  with check (auth.uid() = requester_id and status = 'pending');

create policy "Participants can update friendships"
  on public.friendships for update
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

create policy "Participants can remove friendships"
  on public.friendships for delete
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- ============================================================
-- 8. REALTIME PUBLICATION
-- ============================================================
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_players'
  ) then
    alter publication supabase_realtime add table public.room_players;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'room_messages'
  ) then
    alter publication supabase_realtime add table public.room_messages;
  end if;
end $$;

-- ============================================================
-- 9. STORAGE BUCKET FOR AVATARS
-- ============================================================
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict (id) do nothing;

create policy "Avatar images are publicly accessible"
  on storage.objects for select
  using (bucket_id = 'avatars');

create policy "Users can upload their own avatar"
  on storage.objects for insert
  with check (
    bucket_id = 'avatars'
    and auth.role() = 'authenticated'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "Users can update their own avatar"
  on storage.objects for update
  using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
