-- Frame reliability (user, 2026-10-04: "if i ship this product i cannot have this issue"; "a way for
-- the Pi to connect to any other wifi network when a user changes location").

-- What the frame reports about its connection (no passwords): state, network, signal, saved
-- networks, power warnings; and whether its clock is confirmed (NTP or server time).
alter table devices add column net jsonb;
alter table devices add column time_ok boolean;

-- Networks added in the app before a move. The password is encrypted (CALENDAR_TOKEN_KEY) and
-- wiped as soon as the frame reports the result; requests expire after 7 days. Server-only.
create table wifi_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  device_id uuid not null references devices on delete cascade,
  ssid text not null check (char_length(ssid) between 1 and 32),
  psk_enc text,
  status text not null default 'pending' check (status in ('pending', 'saved', 'failed')),
  error text,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  check (status = 'pending' or psk_enc is null)
);
create index wifi_requests_device on wifi_requests (device_id, status);
alter table wifi_requests enable row level security;
revoke all on wifi_requests from anon, authenticated;
