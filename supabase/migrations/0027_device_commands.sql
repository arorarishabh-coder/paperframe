-- Remote frame management (user, 2026-10-04: "there has to be a way to manage pi board"; "build
-- remote management first"). Commands ride the frame's normal check-in (works behind any router,
-- no SSH): the app queues one, the frame's next sync carries it, the frame reports the result.

create table device_commands (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null references devices on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  kind text not null check (kind in ('refresh', 'restart', 'reboot', 'wifi_setup', 'send_logs', 'update')),
  status text not null default 'pending' check (status in ('pending', 'sent', 'done', 'failed', 'expired')),
  result text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  done_at timestamptz
);
create index device_commands_device on device_commands (device_id, status, created_at);
alter table device_commands enable row level security;
revoke all on device_commands from anon, authenticated; -- server-only: the app goes through server actions

-- Health the frame reports with each ack (no secrets): uptime, Wi-Fi service mode, last update outcome.
alter table devices add column health jsonb;
grant select (health) on devices to authenticated;
