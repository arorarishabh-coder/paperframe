-- 7.6 Morning briefing (user pick 2026-10-04): a "Good morning" page, 5-9 AM local, first in the rotation.
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['morning','home','weather','photos','portfolio','news','notes','commute']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['morning','home','weather','photos','portfolio','news','notes','commute']::text[]);
alter table settings
  alter column page_order set default array['morning','home','weather','photos','portfolio','news','notes','commute'],
  alter column pages_enabled set default array['morning','home','weather','photos','portfolio','news','notes','commute'];
-- Existing users: Morning goes first and is on. The frame only shows it 5-9 AM.
update settings set page_order = array['morning'] || page_order where not ('morning' = any(page_order));
update settings set pages_enabled = array['morning'] || pages_enabled where not ('morning' = any(pages_enabled));

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('morning', 'home', 'weather', 'photos', 'portfolio', 'news', 'notes', 'commute'));
