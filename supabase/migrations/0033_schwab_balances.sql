-- Portfolio summary (user ask 2026-10-06, from Schwab's Account Summary): total accounts value and
-- total cash & cash investments, read with the positions. Server-only like the rest of oauth_links.
alter table oauth_links add column account_value numeric, add column cash numeric;
