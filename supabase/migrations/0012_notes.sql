-- 7.2 Family note board (user request 2026-10-04): short notes shown on the frame's Notes page.
-- Posted from the app by the owner, or by family through a private link (no sign-in).

create table notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  body text not null check (char_length(body) between 1 and 140),
  author text check (author is null or char_length(author) between 1 and 30),
  via_link boolean not null default false,          -- posted through the family link
  created_at timestamptz not null default now(),
  expires_at timestamptz                             -- null = until removed
);
create index notes_user_created on notes (user_id, created_at desc);
alter table notes enable row level security;
create policy owner_all on notes for all
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()));

-- The family link: whoever holds it can post to this user's frame. Only a hash of the token is
-- stored; the owner can replace the link at any time. Server-only (no client access).
create table note_links (
  user_id uuid primary key references auth.users on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now()
);
alter table note_links enable row level security;
revoke all on note_links from anon, authenticated;

-- "notes" becomes a page type everywhere pages are enumerated.
alter table settings drop constraint settings_page_order_check, drop constraint settings_pages_enabled_check;
alter table settings
  add constraint settings_page_order_check check (page_order <@ array['home','weather','photos','portfolio','news','notes']::text[]),
  add constraint settings_pages_enabled_check check (pages_enabled <@ array['home','weather','photos','portfolio','news','notes']::text[]);
alter table settings
  alter column page_order set default array['home','weather','photos','portfolio','news','notes'],
  alter column pages_enabled set default array['home','weather','photos','portfolio','news','notes'];
-- Existing users: Notes goes last and is on. The frame only shows it while there are notes.
update settings set page_order = page_order || array['notes'] where not ('notes' = any(page_order));
update settings set pages_enabled = pages_enabled || array['notes'] where not ('notes' = any(pages_enabled));

alter table devices drop constraint devices_push_page_check;
alter table devices add constraint devices_push_page_check
  check (push_page is null or push_page in ('home', 'weather', 'photos', 'portfolio', 'news', 'notes'));
