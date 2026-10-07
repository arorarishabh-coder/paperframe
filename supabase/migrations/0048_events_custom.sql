-- Local events for anyone, anywhere (user, 2026-10-07): where (the weather city, or another
-- city/zip), when (weekend / 7 / 14 days), up to 5 favourite keywords, and a family-friendly filter.
alter table settings
  add column events_place jsonb check (events_place is null or (jsonb_typeof(events_place) = 'object')),  -- {label, lat, lon}; null = the weather city
  add column events_when text not null default 'week' check (events_when in ('weekend', 'week', 'fortnight')),
  add column events_keywords text[] not null default '{}' check (cardinality(events_keywords) <= 5),
  add column events_family boolean not null default true;
