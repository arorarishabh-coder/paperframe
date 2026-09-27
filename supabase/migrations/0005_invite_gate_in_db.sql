-- QA-42 (P1): invite-only must hold at the database, not only in the Next.js app.
-- Anyone can reach Supabase directly with the public anon key, so every policy that grants
-- access now also requires the caller's email to be on the invite list.

create or replace function public.is_invited() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.allowed_emails
    where email = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
$$;
revoke all on function public.is_invited() from public;
grant execute on function public.is_invited() to anon, authenticated;

-- Owner tables. `(select …)` makes Postgres evaluate each check once per query, not per row.
do $$ declare t text; begin
  foreach t in array array['settings', 'photos', 'portfolio_lots', 'news_prefs'] loop
    execute format('drop policy owner_all on %I', t);
    execute format(
      'create policy owner_all on %I for all
         using (user_id = (select auth.uid()) and (select public.is_invited()))
         with check (user_id = (select auth.uid()) and (select public.is_invited()))', t);
  end loop;
end $$;

drop policy owner_read on devices;
drop policy owner_rename on devices;
create policy owner_read on devices for select using (user_id = (select auth.uid()) and (select public.is_invited()));
create policy owner_rename on devices for update
  using (user_id = (select auth.uid()) and (select public.is_invited()))
  with check (user_id = (select auth.uid()) and (select public.is_invited()));

drop policy owner_read on caption_history;
drop policy owner_insert on caption_history;
create policy owner_read on caption_history for select using (user_id = (select auth.uid()) and (select public.is_invited()));
create policy owner_insert on caption_history for insert with check (user_id = (select auth.uid()) and (select public.is_invited()));

drop policy owner_read on rendered_pages;
create policy owner_read on rendered_pages for select using (user_id = (select auth.uid()) and (select public.is_invited()));

-- Shared data: invited users only (not merely "signed in").
do $$ declare t text; begin
  foreach t in array array['quotes', 'quote_history', 'news_items', 'weather_snapshots'] loop
    execute format('drop policy read_all on %I', t);
    execute format('create policy read_all on %I for select to authenticated using ((select public.is_invited()))', t);
  end loop;
end $$;

-- Storage: an uninvited account can't upload, list or delete anything.
drop policy "photos: owner read" on storage.objects;
drop policy "photos: owner upload" on storage.objects;
drop policy "photos: owner delete" on storage.objects;
create policy "photos: owner read" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_invited()));
create policy "photos: owner upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_invited()));
create policy "photos: owner delete" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.is_invited()));

-- "Before User Created" auth hook: refuse to create accounts for emails not on the list.
-- Enable it in the Supabase dashboard: Authentication → Hooks → Before User Created →
-- Postgres function → public.hook_before_user_created.
create or replace function public.hook_before_user_created(event jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(coalesce(event -> 'user' ->> 'email', ''));
begin
  if exists (select 1 from public.allowed_emails a where a.email = v_email) then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 403,
    'message', 'This Paperframe is private. Ask its owner to add your Google account.'));
end;
$$;
revoke all on function public.hook_before_user_created(jsonb) from public, anon, authenticated;
grant execute on function public.hook_before_user_created(jsonb) to supabase_auth_admin;
