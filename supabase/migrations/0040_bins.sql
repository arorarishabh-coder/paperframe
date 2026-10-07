-- Trash & recycling day (user ask 2026-10-07): no page of its own, just a small icon next to the
-- collection day on the Agenda page. Days are 0 = Sunday … 6 = Saturday. Recycling can be every
-- other week: `recycling_anchor` is any date that is a recycling day.
alter table settings
  add column trash_day smallint check (trash_day between 0 and 6),
  add column recycling_day smallint check (recycling_day between 0 and 6),
  add column recycling_every smallint not null default 1 check (recycling_every in (1, 2)),
  add column recycling_anchor date;
