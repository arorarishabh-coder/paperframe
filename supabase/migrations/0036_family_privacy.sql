-- QA of 0035 (P1): the old shared link's history was merged into one "Family" person, so anyone
-- holding that link would have seen every earlier family note and the replies. The family member's
-- page now shows only notes from `visible_from` on: migrated people start empty on their side (the
-- owner still sees the whole history in the app). New people see everything (null = no cutoff).
alter table family_members add column visible_from timestamptz;
update family_members set visible_from = now();

-- Only the server sets which person a note came from (users can't file their own notes under a
-- person, or probe other accounts' person ids).
create or replace function notes_member_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if (select auth.role()) in ('authenticated', 'anon') and new.member_id is distinct from (case when tg_op = 'UPDATE' then old.member_id else null end) then
    raise exception 'member_id is set by the server';
  end if;
  return new;
end $$;
create trigger notes_member_guard before insert or update on notes for each row execute function notes_member_guard();
