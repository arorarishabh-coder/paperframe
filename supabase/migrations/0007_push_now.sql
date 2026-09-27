-- D8 (user decision): "Push now". The owner asks the frame to refresh; the frame sees the new
-- push id at its next check-in (claimed frames check in every 60 s) and does a full redraw.
alter table devices add column push_requested_at timestamptz;
-- Written only by the server (service role); owners don't read it directly.
