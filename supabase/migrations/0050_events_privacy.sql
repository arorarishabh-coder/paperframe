-- QA fixes for local events (2026-10-07).
-- 1. events_cache is server-only: its keys described other people's choices. Keys are now hashes;
--    old rows go (the next job run refills them).
drop policy if exists signed_in_read on events_cache;
revoke all on events_cache from anon, authenticated;
delete from events_cache;
alter table events_cache drop constraint if exists events_cache_key_check;
alter table events_cache add constraint events_cache_key_check check (key ~ '^[0-9a-f]{64}$');

-- 2. The same limits saveEvents applies, at the database (settings rows are writable by their owner).
alter table settings
  add constraint settings_events_keywords_len check (char_length(array_to_string(events_keywords, '|')) <= 5 * 41),
  add constraint settings_events_place_shape check (
    events_place is null or (
      jsonb_typeof(events_place->'lat') = 'number' and jsonb_typeof(events_place->'lon') = 'number'
      and case when jsonb_typeof(events_place->'lat') = 'number' then abs((events_place->>'lat')::float8) <= 90 and abs((events_place->>'lon')::float8) <= 180 else false end
      and char_length(coalesce(events_place->>'label', '')) <= 40));

-- 3. New frames: Events starts switched off (a new page on the glass is opt-in, Settings → Pages).
--    Existing frames keep what they have.
alter table settings
  alter column pages_enabled set default array['morning','agenda','day','home','world','weather','photos','portfolio','sports','news','notes','commute','reminders'];
