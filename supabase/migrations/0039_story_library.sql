-- Story library (user ask 2026-10-06: "keep a record of the stories on the phone app. Do not delete
-- it"). One row per account and story: when it was first and last read, how often, and where the
-- reader stopped. Nothing here is ever deleted by the app (only with the account itself).
create table story_library (
  user_id uuid not null references auth.users on delete cascade,
  story_id text not null check (char_length(story_id) between 1 and 40),
  first_read_at timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  times_read int not null default 1 check (times_read >= 0),
  last_page int not null default 0 check (last_page >= 0),
  primary key (user_id, story_id)
);
alter table story_library enable row level security;
create policy owner_read on story_library for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on story_library from anon, authenticated;
