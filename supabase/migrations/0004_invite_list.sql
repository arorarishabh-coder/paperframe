-- User decision D6 (2026-09-27): invite-only. Emails here (plus ADMIN_EMAILS in the server env)
-- may sign in; anyone else is signed out and their auto-created auth user removed.
create table allowed_emails (
  email text primary key check (email = lower(email)),
  note text,
  added_at timestamptz not null default now()
);
alter table allowed_emails enable row level security;       -- no policies
revoke all on allowed_emails from anon, authenticated;      -- server (service role) only
