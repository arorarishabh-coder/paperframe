-- Story time QA: frames check in every 20 s only for a while after the owner opens the Story
-- screen (so "Read on the frame" opens quickly), and every 60 s otherwise.
alter table devices add column fast_poll_until timestamptz;
