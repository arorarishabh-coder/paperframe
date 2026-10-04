-- User decision 2026-10-04: remove "paste a calendar link" (iCal/ICS). Calendars come only from
-- connected Google / Microsoft 365 accounts. Pasted links (and their events) are deleted.
delete from calendar_feeds where kind = 'ics';
alter table calendar_feeds drop constraint calendar_feeds_source;
alter table calendar_feeds drop constraint calendar_feeds_kind_check;
alter table calendar_feeds add constraint calendar_feeds_kind_check check (kind in ('google', 'microsoft'));
alter table calendar_feeds alter column kind drop default;
alter table calendar_feeds alter column remote_id set not null;
alter table calendar_feeds drop column url;
drop index calendar_feeds_remote_unique;
create unique index calendar_feeds_remote_unique on calendar_feeds (user_id, kind, remote_id);
