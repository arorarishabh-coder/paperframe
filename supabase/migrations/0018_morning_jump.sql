-- prd-qa (7.6): jump the frame to the morning page once a day, when it first appears outside quiet hours.
-- Local date of the last jump, so a later "Show on frame" tap isn't overridden.
alter table devices add column morning_pushed_on date;
