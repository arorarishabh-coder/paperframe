-- Kids' routine chart (user ask 2026-10-07). A routine (Morning, Bedtime…) is a short list of
-- picture steps shown on the frame during its time window on its days; steps are ticked from the
-- phone and the ticks reset every day (one progress row per routine per local date).
create table routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  child_name text check (child_name is null or char_length(child_name) between 1 and 30),
  start_time time not null,
  end_time time not null,
  days smallint[] not null default array[0,1,2,3,4,5,6] check (days <@ array[0,1,2,3,4,5,6]::smallint[] and cardinality(days) between 1 and 7),
  steps jsonb not null default '[]' check (jsonb_typeof(steps) = 'array' and jsonb_array_length(steps) between 1 and 8),
  position int not null default 0,
  created_at timestamptz not null default now()
);
create index routines_user on routines (user_id, position);
alter table routines enable row level security;
create policy owner_all on routines for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()));

create table routine_progress (
  routine_id uuid not null references routines on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  done int[] not null default '{}',
  updated_at timestamptz not null default now(),
  primary key (routine_id, day)
);
alter table routine_progress enable row level security;
create policy owner_all on routine_progress for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()) and exists (select 1 from routines r where r.id = routine_id and r.user_id = (select auth.uid())));

-- "routine" is a page type the frame can be sent; it is not in the settings rotation (it appears
-- only during a routine's window).
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'world', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders', 'story', 'routine'));
