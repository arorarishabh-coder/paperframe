-- 0052: Word of the day + Medicines (user ask 2026-11-15).
--  * "word": an uncommon English word a day from a fixed list in the app (lib/words.ts). No table, no AI.
--  * "meds": the family's medicines and vitamins. The frame shows today's plan (drawn once a day);
--    doses are ticked in the app. Health data: owner-only (RLS), never sent to AI, never on family links.

create table meds (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  person text not null check (char_length(person) between 1 and 24),
  name text not null check (char_length(name) between 1 and 40),
  dose text check (dose is null or char_length(dose) between 1 and 30),
  slots text[] not null check (cardinality(slots) between 1 and 4 and slots <@ array['morning','midday','evening','bedtime']::text[]),
  days smallint[] not null default array[0,1,2,3,4,5,6]::smallint[]
    check (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[]),  -- 0 = Sunday
  note text check (note is null or char_length(note) <= 40),     -- "with food"
  position smallint not null default 0,
  created_at timestamptz not null default now()
);
create index meds_user_idx on meds (user_id, position);
alter table meds enable row level security;
create policy owner_all on meds for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()));

-- One row per dose taken: (medicine, local day, slot). Unticking deletes the row.
create table med_doses (
  user_id uuid not null references auth.users on delete cascade,
  med_id uuid not null references meds (id) on delete cascade,
  day date not null,
  slot text not null check (slot in ('morning','midday','evening','bedtime')),
  taken_at timestamptz not null default now(),
  primary key (med_id, day, slot)
);
create index med_doses_user_day_idx on med_doses (user_id, day);
alter table med_doses enable row level security;
-- A dose can only point at the same user's medicine.
create policy owner_all on med_doses for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()) and exists (select 1 from meds m where m.id = med_id and m.user_id = (select auth.uid())));

-- Page lists: "meds" after "day", "word" after "news". Both on for existing frames (the user asked for them).
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','news','word','notes','commute','reminders'];
update settings set page_order = (
  case when 'day' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'day')], array_cat(array['meds'], page_order[array_position(page_order, 'day') + 1:]))
    else array['meds'] || page_order end)
  where not ('meds' = any(page_order));
update settings set page_order = (
  case when 'news' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'news')], array_cat(array['word'], page_order[array_position(page_order, 'news') + 1:]))
    else page_order || array['word'] end)
  where not ('word' = any(page_order));
update settings set pages_enabled = pages_enabled || array['meds'] where not ('meds' = any(pages_enabled));
update settings set pages_enabled = pages_enabled || array['word'] where not ('word' = any(pages_enabled));
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'meds', 'home', 'world', 'weather', 'photos', 'portfolio', 'sports', 'events', 'news', 'word', 'notes', 'commute', 'reminders', 'story', 'routine'));
