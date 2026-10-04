-- Notes to loved ones, v2 (user pick 2026-10-04; the #2 e-ink use in our Reddit research, top ask
-- "save the doodles"): a note can be a drawing, and notes that leave the frame go to a history the
-- owner can save from and show again.

-- A drawing lives in Storage at photos/<user_id>/doodles/<note id>.png (owner folder, server writes).
alter table notes add column doodle_path text check (doodle_path is null or char_length(doodle_path) between 10 and 200);
-- Text is optional when there's a drawing; a note always has one or the other.
alter table notes drop constraint notes_body_check;
alter table notes add constraint notes_body_check check (char_length(body) <= 140);
alter table notes add constraint notes_has_content check (char_length(body) >= 1 or doodle_path is not null);

-- History: "Remove" takes a note off the frame (removed_at) instead of deleting it. Saved notes are
-- kept until deleted; the rest are pruned 90 days after they leave the frame.
alter table notes add column removed_at timestamptz;
alter table notes add column saved boolean not null default false;
create index notes_user_active on notes (user_id, created_at desc) where removed_at is null;
