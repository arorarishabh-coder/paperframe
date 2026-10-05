-- World Clock page (user, 2026-10-04): "a page with World clock where i can add multiple different
-- locations in the backend and the page displays the time and date in those locations right now".
-- Up to 6 places: [{ "label": "Tokyo", "tz": "Asia/Tokyo" }]. Each clock ticks on the frame itself.
alter table settings add column world_clocks jsonb not null default '[]'::jsonb
  check (jsonb_typeof(world_clocks) = 'array' and jsonb_array_length(world_clocks) <= 6);

alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','agenda','day','home','world','weather','photos','portfolio','news','notes','commute','reminders']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','agenda','day','home','world','weather','photos','portfolio','news','notes','commute','reminders']::text[]);
alter table settings
  alter column page_order set default array['morning','agenda','day','home','world','weather','photos','portfolio','news','notes','commute','reminders'],
  alter column pages_enabled set default array['morning','agenda','day','home','world','weather','photos','portfolio','news','notes','commute','reminders'];
-- Existing users: World Clock goes after Home and is on (it shows only once places are added).
update settings set page_order = (
  case when 'home' = any(page_order)
    then array_cat(page_order[1:array_position(page_order, 'home')], array_cat(array['world'], page_order[array_position(page_order, 'home') + 1:]))
    else page_order || array['world'] end)
  where not ('world' = any(page_order));
update settings set pages_enabled = pages_enabled || array['world'] where not ('world' = any(pages_enabled));
alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'agenda', 'day', 'home', 'world', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute', 'reminders'));
