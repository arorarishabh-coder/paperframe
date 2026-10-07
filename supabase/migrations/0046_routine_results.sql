-- Kids' habit tracker, phase 1 + 2 (user ask 2026-10-07): after a routine, a results page shows the
-- steps done, this week's stars, and a short encouraging message (AI when available, else a vetted
-- message bank). Bedtime results show the next morning; morning results after school.
alter table routines
  add column child_age smallint check (child_age is null or child_age between 2 and 10),
  add column results_time time,               -- when the results page shows (for an hour); null = off
  add column ai_messages boolean not null default true;
update routines set results_time = case when start_time >= '16:00' then '06:30'::time else '15:30'::time end where results_time is null;

-- One message per routine per day, so the frame and the app say the same thing all day.
create table routine_messages (
  routine_id uuid not null references routines on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  day date not null,
  message text not null check (char_length(message) between 1 and 120),
  source text not null check (source in ('ai', 'bank')),
  created_at timestamptz not null default now(),
  primary key (routine_id, day)
);
alter table routine_messages enable row level security;
create policy owner_read on routine_messages for select using (user_id = (select auth.uid()) and (select public.is_invited()));
revoke insert, update, delete on routine_messages from anon, authenticated;
