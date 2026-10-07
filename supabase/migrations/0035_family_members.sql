-- One family link per person (user pick 2026-10-06): "the family link can get lost". Each person
-- the owner adds (Mom, Sam…) gets their own link. The token is kept encrypted (AES-256-GCM with
-- CALENDAR_TOKEN_KEY) so the owner can copy or share it again any time; only its hash is used to
-- look a link up. Turning a link off keeps the person's conversation. Server-only table.
create table family_members (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 30),
  token_hash text unique,          -- null once the link is turned off
  token_enc text,                  -- null for a link migrated from 0012 (its token was never stored)
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  check ((token_hash is null) = (revoked_at is not null))
);
create index family_members_user on family_members (user_id, created_at);
alter table family_members enable row level security;
revoke all on family_members from anon, authenticated;

-- Which person a family note came from: their conversation thread.
alter table notes add column member_id uuid references family_members on delete set null;
create index notes_member on notes (member_id, created_at desc) where member_id is not null;

-- The old single link becomes a person called "Family" (same link keeps working), and its notes
-- become that person's conversation.
insert into family_members (user_id, name, token_hash, created_at)
  select user_id, 'Family', token_hash, created_at from note_links;
update notes n set member_id = m.id from family_members m where n.via_link and n.user_id = m.user_id and n.member_id is null;
-- Notes from a link that was turned off earlier: one "Family" person holding that history.
insert into family_members (user_id, name, token_hash, revoked_at)
  select distinct n.user_id, 'Family', null::text, now() from notes n where n.via_link and n.member_id is null;
update notes n set member_id = m.id from family_members m where n.via_link and n.user_id = m.user_id and n.member_id is null and m.revoked_at is not null;
drop table note_links;
