-- Apple data via an iPhone Shortcut (user request 2026-10-04: sleep + reminders). The phone pushes;
-- there is no Apple cloud API. Only daily summaries are kept, owner-readable, server-written.

-- The shortcut's private key: only its sha256 is stored. One per user; revocable.
create table apple_links (
  user_id uuid primary key references auth.users on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_sync_at timestamptz
);
alter table apple_links enable row level security;
revoke all on apple_links from anon, authenticated;   -- server only (the app shows status via the server)

-- One row per night (keyed by the local date the user woke up).
create table sleep_nights (
  user_id uuid not null references auth.users on delete cascade,
  night date not null,
  asleep_min int not null check (asleep_min between 0 and 1440),
  in_bed_min int check (in_bed_min between 0 and 1440),
  deep_min int, rem_min int, core_min int, awake_min int,  -- null when no stage data (no Apple Watch)
  bedtime timestamptz,
  wake_at timestamptz,
  received_at timestamptz not null default now(),
  primary key (user_id, night)
);
alter table sleep_nights enable row level security;
create policy owner_read on sleep_nights for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on sleep_nights from anon, authenticated;

-- The latest snapshot of one Reminders list (replaced on every sync).
create table reminder_lists (
  user_id uuid primary key references auth.users on delete cascade,
  list_name text not null check (char_length(list_name) between 1 and 40),
  items jsonb not null default '[]',               -- [{ "title": "Milk", "due": "2026-10-05T09:00:00Z" | null }]
  received_at timestamptz not null default now()
);
alter table reminder_lists enable row level security;
create policy owner_read on reminder_lists for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on reminder_lists from anon, authenticated;

-- "reminders" becomes a page type.
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','home','weather','photos','portfolio','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','home','weather','photos','portfolio','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','home','weather','photos','portfolio','news','notes','commute','reminders'];
update settings set page_order = page_order || array['reminders'] where not ('reminders' = any(page_order));
update settings set pages_enabled = pages_enabled || array['reminders'] where not ('reminders' = any(pages_enabled));

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'home', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders'));
