-- User request 2026-10-04: the Briefing is fully AI-written and fits its column with no cut-off text.
-- The AI writes a short frame headline next to the (now shorter) frame extract. Stories without one
-- are re-digested by the news job.
alter table news_items add column frame_title text;
