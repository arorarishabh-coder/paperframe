-- Story time (user ask 2026-10-06): read a picture book on the frame, turning pages from the phone
-- "like a Kindle". One open story per account. `seq` goes up on every turn; the frame holds a
-- waiting request (/api/device/story/wait) that answers as soon as it changes. Server-written only.
create table story_sessions (
  user_id uuid primary key references auth.users on delete cascade,
  story_id text not null check (char_length(story_id) between 1 and 40),
  page int not null default 0 check (page >= 0),
  seq bigint not null default 1,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  frame_seen_at timestamptz             -- the frame's waiting request last checked in (the app shows "on the frame")
);
alter table story_sessions enable row level security;
create policy owner_read on story_sessions for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on story_sessions from anon, authenticated;

-- "story" is a page type the frame can be sent (never in the settings rotation).
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'world', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders', 'story'));
