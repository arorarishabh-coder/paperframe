-- Calendar (user pick 2026-10-04, the top ask on e-ink dashboards in our Reddit research): Google,
-- iCloud or Outlook calendars added by their private iCal/ICS link. Read-only; refreshed every 15 min.

-- The links are secrets (anyone with one can read the calendar): server-only, like the other keys.
create table calendar_feeds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  label text not null check (char_length(label) between 1 and 30),
  url text not null check (char_length(url) between 10 and 2000),
  last_ok_at timestamptz,
  last_error text,
  created_at timestamptz not null default now()
);
create index calendar_feeds_user on calendar_feeds (user_id);
alter table calendar_feeds enable row level security;
revoke all on calendar_feeds from anon, authenticated;

-- Upcoming events (now−1 day … now+14 days), replaced per feed on every refresh.
create table calendar_events (
  id bigint generated always as identity primary key,
  feed_id uuid not null references calendar_feeds on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  title text not null,
  location text,
  start_at timestamptz not null,
  end_at timestamptz,
  all_day boolean not null default false,
  day date                         -- for all-day events: the calendar date (no time-zone shift)
);
create index calendar_events_user_start on calendar_events (user_id, start_at);
alter table calendar_events enable row level security;
create policy owner_read on calendar_events for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on calendar_events from anon, authenticated;

-- "agenda" becomes a page type (after Morning, so the day's plan comes early in the rotation).
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','home','weather','photos','portfolio','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','home','weather','photos','portfolio','news','notes','commute','reminders'];
-- Existing users: Agenda goes right after Morning (or first) and is on. It shows only with events.
update settings set page_order = (
  case when 'morning' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'morning')], array_cat(array['agenda'], page_order[array_position(page_order, 'morning') + 1:]))
    else array['agenda'] || page_order end)
  where not ('agenda' = any(page_order));
update settings set pages_enabled = pages_enabled || array['agenda'] where not ('agenda' = any(pages_enabled));

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'home', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders'));
