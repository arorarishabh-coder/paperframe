-- Local events page (user ask 2026-10-07): Ticketmaster's Discovery API near the frame's city.
-- Settings: distance and the kinds of events; a shared cache per area and choice (refreshed every 6 h).
alter table settings
  add column events_radius smallint not null default 25 check (events_radius between 5 and 100),
  add column events_types text[] not null default array['music','sports','arts','family']
    check (events_types <@ array['music','sports','arts','family','comedy','film']::text[]);

create table events_cache (
  key text primary key check (char_length(key) between 1 and 200),   -- "32.95,-97.02|25|arts,family,music,sports"
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table events_cache enable row level security;
create policy signed_in_read on events_cache for select using ((select public.is_invited()));
revoke insert, update, delete on events_cache from anon, authenticated;

-- "events" joins the page lists after Sports, switched on (shows once there are events nearby).
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','home','world','weather','photos','portfolio','sports','events','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','home','world','weather','photos','portfolio','sports','events','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','home','world','weather','photos','portfolio','sports','events','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','home','world','weather','photos','portfolio','sports','events','news','notes','commute','reminders'];
update settings set page_order = (
  case when 'sports' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'sports')], array_cat(array['events'], page_order[array_position(page_order, 'sports') + 1:]))
    else page_order || array['events'] end)
  where not ('events' = any(page_order));
update settings set pages_enabled = pages_enabled || array['events'] where not ('events' = any(pages_enabled));
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'world', 'weather', 'photos', 'portfolio', 'sports', 'events', 'news', 'notes', 'commute', 'reminders', 'story', 'routine'));
