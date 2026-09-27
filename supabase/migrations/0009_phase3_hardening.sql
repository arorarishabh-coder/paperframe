-- QA round 5 (Phase 3 audit).

-- QA-72: stop retrying a photo that keeps failing to caption (and don't let it block newer ones).
alter table photos add column caption_attempts int not null default 0;
alter table photos add column caption_error text;

-- QA-75: weather snapshots are keyed by each user's ~1 km location; only the server reads them.
drop policy read_all on weather_snapshots;
revoke all on weather_snapshots from anon, authenticated;
