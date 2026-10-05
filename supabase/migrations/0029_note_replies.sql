-- Two-way notes (user pick 2026-10-04, Reddit research A5: "near real-time 2-way doodle
-- communication"). No button on the frame: a note is marked seen when the frame shows the Notes page
-- with it, and the household replies from the app. Family members see both on their link page.

alter table notes add column seen_at timestamptz;

create table note_replies (
  id uuid primary key default gen_random_uuid(),
  note_id uuid not null references notes on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  body text not null check (char_length(body) between 1 and 140),
  author text check (author is null or char_length(author) between 1 and 30),
  created_at timestamptz not null default now()
);
create index note_replies_note on note_replies (note_id, created_at);
alter table note_replies enable row level security;
-- The frame owner reads and writes replies on their own notes; family members read them only
-- through the server (their link token), never directly.
create policy owner_all on note_replies for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (
    user_id = (select auth.uid()) and (select public.is_invited())
    and exists (select 1 from notes n where n.id = note_id and n.user_id = (select auth.uid()))
  );
