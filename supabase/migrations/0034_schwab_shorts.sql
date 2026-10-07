-- Short positions from Schwab (user's account summary counts them, e.g. -10 XYZ): synced rows may
-- have negative shares. Manual holdings stay positive (the app also checks).
alter table portfolio_lots drop constraint portfolio_lots_shares_check;
alter table portfolio_lots add constraint portfolio_lots_shares_check check (shares <> 0 and (shares > 0 or connection_provider is not null));
