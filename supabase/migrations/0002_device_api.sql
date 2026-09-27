-- Phase 1b: device API support.

-- Rendered page bitmaps the device downloads. Private and without policies: only the
-- server (service role) reads or writes; devices fetch through /api/device/image.
insert into storage.buckets (id, name, public) values ('renders', 'renders', false) on conflict (id) do nothing;

-- Sliding-window rate limiting for /register and /claim (works across serverless instances).
create table rate_events (
  key text not null,                                   -- e.g. 'register:<ip>', 'claim:<user_id>'
  at timestamptz not null default now()
);
create index rate_events_key_at on rate_events (key, at);
alter table rate_events enable row level security;     -- no policies: invisible to app users

-- Look devices up by token hash on every sync.
create index if not exists devices_token_hash on devices (token_hash);
create index if not exists devices_claim_code on devices (claim_code) where claim_code is not null;
