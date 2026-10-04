-- Connected accounts (user pick 2026-10-04): sign in with Google (calendar) or Microsoft 365
-- (Outlook calendar + optional email → AI task list) instead of pasting secret iCal links.

-- One connection per provider per user. The refresh token is AES-256-GCM encrypted with
-- CALENDAR_TOKEN_KEY (server env) before it is stored; the table is server-only.
create table oauth_links (
  user_id uuid not null references auth.users on delete cascade,
  provider text not null check (provider in ('google', 'microsoft')),
  account_email text not null check (char_length(account_email) between 1 and 320),
  refresh_token_enc text not null,
  mail_enabled boolean not null default false,   -- Microsoft only: summarise email into tasks
  connected_at timestamptz not null default now(),
  last_ok_at timestamptz,
  last_error text,
  primary key (user_id, provider),
  check (provider = 'microsoft' or not mail_enabled)
);
alter table oauth_links enable row level security;
revoke all on oauth_links from anon, authenticated;

-- Each connected calendar the user switches on is a feed like an iCal link, so events, the job and
-- the frame pages are shared. Connected feeds have no link: they carry the provider's calendar id.
alter table calendar_feeds add column kind text not null default 'ics' check (kind in ('ics', 'google', 'microsoft'));
alter table calendar_feeds add column remote_id text check (remote_id is null or char_length(remote_id) between 1 and 500);
alter table calendar_feeds alter column url drop not null;
alter table calendar_feeds drop constraint calendar_feeds_url_check;
alter table calendar_feeds add constraint calendar_feeds_source check (
  (kind = 'ics' and url is not null and char_length(url) between 10 and 2000 and remote_id is null)
  or (kind <> 'ics' and remote_id is not null and url is null)
);
create unique index calendar_feeds_remote_unique on calendar_feeds (user_id, kind, remote_id) where kind <> 'ics';

-- Email → tasks. Only the AI's output is kept (never the emails). Owner-readable, server-written.
create table mail_tasks (
  user_id uuid primary key references auth.users on delete cascade,
  tasks jsonb not null default '[]',      -- [{ "task": "...", "from": "...", "due": "Fri" | null }]
  summary text,                           -- one line: "12 new emails, 3 need you"
  input_hash text,                        -- hash of the message ids summarised (skip when unchanged)
  mail_count int not null default 0,
  updated_at timestamptz not null default now()
);
alter table mail_tasks enable row level security;
create policy owner_read on mail_tasks for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on mail_tasks from anon, authenticated;

-- "day" page type, My Day (user ask: one screen with calendar events + the AI email summary and tasks),
-- after Agenda. It shows only when there is something to show.
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','home','weather','photos','portfolio','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','home','weather','photos','portfolio','news','notes','commute','reminders'];
update settings set page_order = (
  case when 'agenda' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'agenda')], array_cat(array['day'], page_order[array_position(page_order, 'agenda') + 1:]))
    else array['day'] || page_order end)
  where not ('day' = any(page_order));
update settings set pages_enabled = pages_enabled || array['day'] where not ('day' = any(pages_enabled));
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders'));
