-- QA round 2 hardening (QA-28, P3s).

-- QA-28: a user must not be able to point their rows at someone else's photo or file.
alter table photos add constraint photos_original_path_owner check (original_path like user_id::text || '/%');
alter table photos add constraint photos_panel_path_owner check (panel_path is null or panel_path like user_id::text || '/%');
alter table photos add constraint photos_user_id_id_key unique (user_id, id);

alter table settings drop constraint settings_pinned_photo_fk;
alter table settings add constraint settings_pinned_photo_fk
  foreign key (user_id, pinned_photo_id) references photos (user_id, id) on delete set null (pinned_photo_id);

alter table caption_history drop constraint caption_history_photo_id_fkey;
alter table caption_history add constraint caption_history_photo_fk
  foreign key (user_id, photo_id) references photos (user_id, id) on delete set null (photo_id);

-- P3: clients never need TRUNCATE (it bypasses RLS entirely).
revoke truncate on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate on tables from anon, authenticated;

-- Internal tables: nothing for clients at all.
revoke all on public._migrations, public.rate_events from anon, authenticated;

-- P3: photo uploads limited to 20 MB images (PRD §6).
update storage.buckets
   set file_size_limit = 20971520,
       allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
 where id = 'photos';
