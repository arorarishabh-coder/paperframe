-- Schwab's own numbers (user, 2026-10-07: "these do not match what is on the screen"). Each synced
-- position keeps Schwab's market value, price and day change; the account keeps Schwab-style
-- totals over EVERY position (options and cash funds included), like its Account Summary:
-- market value, day change, cost basis. Cash = accounts value − market value.
alter table portfolio_lots
  add column market_value numeric,
  add column last_price numeric,
  add column day_change numeric,
  add column day_change_pct numeric;
alter table oauth_links
  add column market_value numeric,
  add column day_change numeric,
  add column cost_basis numeric;
