-- Paperframe v1 schema (applied 2026-09-27; later changes go in new numbered migrations)
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- per-user
create table settings (
  user_id uuid primary key references auth.users on delete cascade,
  city text, lat double precision, lon double precision,
  units text not null default 'imperial' check (units in ('imperial','metric')),
  timezone text not null default 'America/Chicago',
  page_order text[] not null default array['home','weather','photos','portfolio','news']
    check (page_order <@ array['home','weather','photos','portfolio','news']::text[]),
  pages_enabled text[] not null default array['home','weather','photos','portfolio','news']
    check (pages_enabled <@ array['home','weather','photos','portfolio','news']::text[]),
  auto_advance boolean not null default true,
  page_dwell_sec int not null default 60 check (page_dwell_sec between 30 and 120),
  photo_interval_sec int not null default 780 check (photo_interval_sec between 60 and 86400),
  pinned_photo_id uuid,
  quiet_start time, quiet_end time,
  quote_style text not null default 'mixed' check (quote_style in ('motivating','romantic','mixed')),
  ai_tone text not null default 'warm',
  updated_at timestamptz not null default now()
);

-- Devices are created and (un)claimed only by server routes using the service role.
create table devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users on delete set null,   -- null = unclaimed
  hw_id text unique not null,
  name text not null default 'Paperframe',
  panel text not null default 'ws75v2',
  token_hash text not null,                                  -- sha256 of the device token; the token itself is never stored
  claim_code text, claim_expires_at timestamptz,
  claimed_at timestamptz,
  last_sync_at timestamptz, current_page text, battery numeric,
  log_tail text, agent_version text,
  created_at timestamptz not null default now()
);

create table photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  original_path text not null,                               -- Supabase Storage: photos/<user_id>/<photo_id>/original.<ext>
  panel_path text,                                           -- dithered page bitmap
  width int, height int, subject text,                       -- people | landscape | food | other
  position int not null default 0,
  caption text, caption_id text, caption_locked boolean not null default false,
  created_at timestamptz not null default now()
);
alter table settings add constraint settings_pinned_photo_fk
  foreign key (pinned_photo_id) references photos on delete set null;

create table caption_history (
  user_id uuid not null references auth.users on delete cascade,
  caption_id text not null,
  photo_id uuid references photos on delete set null,
  caption text not null,
  used_at timestamptz not null default now(),
  primary key (user_id, caption_id)                          -- enforces "never reuse"
);

create table portfolio_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  ticker text not null, shares numeric not null check (shares > 0), cost_basis numeric,
  account_label text, hidden boolean not null default false,
  connection_provider text,                                  -- null in v1; SnapTrade later
  created_at timestamptz not null default now()
);

create table news_prefs (
  user_id uuid not null references auth.users on delete cascade,
  source text not null, enabled boolean not null default true,
  primary key (user_id, source)
);

create table rendered_pages (
  user_id uuid not null references auth.users on delete cascade,
  page text not null, item_id text not null,
  image_path text not null, etag text not null,
  dirty boolean not null default false,
  rendered_at timestamptz not null default now(),
  primary key (user_id, page, item_id)
);

-- ---------------------------------------------------------------- shared data (written by jobs with the service role)
create table quotes (
  ticker text primary key,
  name text,                                                 -- short display name, e.g. "Alphabet"
  last numeric, prev_close numeric, change_pct numeric,
  source text, as_of timestamptz
);

create table quote_history (                                 -- daily closes: portfolio chart + market sparklines
  ticker text not null,
  day date not null,
  close numeric not null,
  primary key (ticker, day)
);

create table news_items (
  id uuid primary key default gen_random_uuid(),
  url text unique not null, source text not null,
  section text,                                              -- Briefing kicker, e.g. "Technology"
  title text not null,
  extract text, image_url text, published_at timestamptz,
  ingested_at timestamptz not null default now()
);

create table weather_snapshots (                             -- one per location, refreshed every 30 min
  loc_key text primary key,                                  -- lat,lon rounded to 2 dp
  data jsonb not null,
  fetched_at timestamptz not null default now()
);

create table ai_cache (
  key text primary key,                                      -- e.g. 'weather:<loc_key>', 'news:<url>'
  value text not null, expires_at timestamptz
);

-- ---------------------------------------------------------------- RLS
alter table settings enable row level security;
alter table photos enable row level security;
alter table portfolio_lots enable row level security;
alter table news_prefs enable row level security;
create policy owner_all on settings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on photos for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on portfolio_lots for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy owner_all on news_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Devices: owners may see theirs and rename it; nothing else from the client.
alter table devices enable row level security;
create policy owner_read on devices for select using (user_id = auth.uid());
create policy owner_rename on devices for update using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke insert, update, delete on devices from anon, authenticated;
grant update (name) on devices to authenticated;
-- token_hash and claim_code stay hidden from the client
revoke select on devices from anon, authenticated;
grant select (id, user_id, name, panel, claimed_at, last_sync_at, current_page, battery, agent_version, created_at) on devices to authenticated;

-- Caption history is append-only, so "never reuse" can't be defeated by deleting rows.
alter table caption_history enable row level security;
create policy owner_read on caption_history for select using (user_id = auth.uid());
create policy owner_insert on caption_history for insert with check (user_id = auth.uid());
revoke update, delete on caption_history from anon, authenticated;

-- Rendered pages are written by the server only.
alter table rendered_pages enable row level security;
create policy owner_read on rendered_pages for select using (user_id = auth.uid());

-- Shared tables: readable by signed-in users, written only by the service role (bypasses RLS).
alter table quotes enable row level security;
alter table quote_history enable row level security;
alter table news_items enable row level security;
alter table weather_snapshots enable row level security;
alter table ai_cache enable row level security;
create policy read_all on quotes for select to authenticated using (true);
create policy read_all on quote_history for select to authenticated using (true);
create policy read_all on news_items for select to authenticated using (true);
create policy read_all on weather_snapshots for select to authenticated using (true);

-- ---------------------------------------------------------------- Storage: private per-user photo bucket
insert into storage.buckets (id, name, public) values ('photos', 'photos', false) on conflict (id) do nothing;
create policy "photos: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = auth.uid()::text);
