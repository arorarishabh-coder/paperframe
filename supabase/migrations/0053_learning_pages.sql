-- Learning pages (user ask 2026-11-16): Idiom, On this day (Wikipedia), Poem of the day, Night sky.
-- All drawn once a day at the morning tick and carried to the frame in its one daily sync; the frame
-- turns through them on its own (no extra server contact).
-- word_between: the Word page also comes up between every other page, each time with the next word
-- (with 30 s pages: a new word every minute). On for existing frames because the user asked for it.

alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','idiom','history','poem','sky','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','idiom','history','poem','sky','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','events','news','word','idiom','history','poem','sky','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','meds','home','world','weather','photos','portfolio','sports','news','word','idiom','history','poem','sky','notes','commute','reminders'];

-- New pages go right after Word (or at the end), in this order.
update settings set page_order = (
  case when 'word' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'word')], array_cat(array['idiom','history','poem','sky'], page_order[array_position(page_order, 'word') + 1:]))
    else page_order || array['idiom','history','poem','sky'] end)
  where not ('idiom' = any(page_order));
update settings set pages_enabled = pages_enabled || array['idiom','history','poem','sky'] where not ('idiom' = any(pages_enabled));

alter table settings add column word_between boolean not null default false;
update settings set word_between = true;

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'meds', 'home', 'world', 'weather', 'photos', 'portfolio', 'sports', 'events', 'news', 'word', 'idiom', 'history', 'poem', 'sky', 'notes', 'commute', 'reminders', 'story', 'routine'));
