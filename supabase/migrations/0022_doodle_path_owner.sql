-- prd-qa N-P1-1 (2026-10-04): the server reads and deletes doodle files with the service role, so a
-- note may only ever point at its own drawing: <user_id>/doodles/<note id>.png (like photos in 0003).
alter table notes add constraint notes_doodle_path_owner
  check (doodle_path is null or doodle_path = user_id::text || '/doodles/' || id::text || '.png');
