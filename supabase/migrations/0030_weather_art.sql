-- Weather picture (user pick 2026-10-05, Reddit research A9: a weather cat that dresses for the
-- weather). 'cat' (default) or the classic outline 'icon'.
alter table settings add column weather_art text not null default 'cat' check (weather_art in ('cat', 'icon'));
