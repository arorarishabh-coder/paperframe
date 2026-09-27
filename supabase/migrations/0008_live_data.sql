-- Phase 3: live data.

-- One row per background job; /api/jobs/tick uses it to decide what's due and to report health.
create table job_runs (
  job text primary key,
  last_run_at timestamptz,
  last_ok_at timestamptz,
  last_error text,
  detail jsonb
);
alter table job_runs enable row level security;   -- server only
revoke all on job_runs from anon, authenticated;

-- A fingerprint of the data a bitmap was drawn from: re-render only when it changes.
alter table rendered_pages add column input_hash text;

-- News: the AI-written frame extract is kept apart from the feed's own description.
alter table news_items add column feed_description text;
create index news_items_published on news_items (published_at desc);
