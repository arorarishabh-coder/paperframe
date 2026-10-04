-- 7.4 Commute (user picks 2026-10-04: several saved places, all day): drive times with traffic from
-- home to up to 3 saved places, refreshed by the commute job (Google Routes API, 6 AM–10 PM local).

create table places (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('home', 'place')),
  label text not null check (char_length(label) between 1 and 20),
  address text not null check (char_length(address) between 3 and 200),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create unique index places_one_home on places (user_id) where kind = 'home';
create index places_user on places (user_id, position);
alter table places enable row level security;
create policy owner_all on places for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()));

-- Latest drive time per saved place. Written by the server only; owners can read their own.
create table commute_times (
  place_id uuid primary key references places on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  minutes int,              -- with current traffic
  typical_minutes int,      -- without traffic (Routes "staticDuration")
  distance_m int,
  via text,                 -- route description, e.g. "I-635 W"
  error text,               -- e.g. "address not found"; shown in the app, not on the frame
  fetched_at timestamptz not null default now()
);
alter table commute_times enable row level security;
create policy owner_read on commute_times for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on commute_times from anon, authenticated;

-- "commute" becomes a page type everywhere pages are enumerated.
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['home','weather','photos','portfolio','news','notes','commute']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['home','weather','photos','portfolio','news','notes','commute']::text[]);
alter table settings
  alter column page_order set default array['home','weather','photos','portfolio','news','notes','commute'],
  alter column pages_enabled set default array['home','weather','photos','portfolio','news','notes','commute'];
-- Existing users: Commute goes last and is on. The frame only shows it once there are drive times.
update settings set page_order = page_order || array['commute'] where not ('commute' = any(page_order));
update settings set pages_enabled = pages_enabled || array['commute'] where not ('commute' = any(pages_enabled));

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('home', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute'));
