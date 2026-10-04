-- "Show on frame" (user request 2026-10-03): Push now can name a page. The frame jumps to it at its
-- next check-in and holds it like a button press (manual_hold_sec), then rotation resumes.
-- null = plain Push now (redraw whatever is showing). Written only by the server (service role).
alter table devices add column push_page text
  check (push_page is null or push_page in ('home', 'weather', 'photos', 'portfolio', 'news'));
