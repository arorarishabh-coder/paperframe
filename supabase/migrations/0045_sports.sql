-- Sports page (user ask 2026-10-07: "your teams' scores and next games… a lot of people track
-- these"). Up to 6 followed teams: [{ "sport": "football", "league": "nfl", "id": "6",
-- "name": "Dallas Cowboys", "abbr": "DAL" }] or, for cricket (matched by team name),
-- [{ "sport": "cricket", "name": "India", "abbr": "IND" }]. Source: ESPN's public feed.
alter table settings add column sports_teams jsonb not null default '[]'::jsonb
  check (jsonb_typeof(sports_teams) = 'array' and jsonb_array_length(sports_teams) <= 6);

-- Shared, per team (not per user): last result, live game, next game. Written by the sports job.
create table sports_cache (
  key text primary key check (char_length(key) between 1 and 120),  -- "football/nfl/6", "cricket/India"
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table sports_cache enable row level security;
create policy signed_in_read on sports_cache for select using ((select public.is_invited()));
revoke insert, update, delete on sports_cache from anon, authenticated;

-- "sports" joins every page list, after Portfolio, switched on (it shows only once teams are picked).
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','home','world','weather','photos','portfolio','sports','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','home','world','weather','photos','portfolio','sports','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','home','world','weather','photos','portfolio','sports','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','home','world','weather','photos','portfolio','sports','news','notes','commute','reminders'];
update settings set page_order = (
  case when 'portfolio' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'portfolio')], array_cat(array['sports'], page_order[array_position(page_order, 'portfolio') + 1:]))
    else page_order || array['sports'] end)
  where not ('sports' = any(page_order));
update settings set pages_enabled = pages_enabled || array['sports'] where not ('sports' = any(pages_enabled));
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'world', 'weather', 'photos', 'portfolio', 'sports', 'news', 'notes', 'commute', 'reminders', 'story', 'routine'));
