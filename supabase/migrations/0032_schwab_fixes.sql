-- QA of 7.5 (2026-10-06): one synced row per account + ticker even when two syncs overlap (the
-- refresh button vs the hourly job), and users can't move created_at (it drives the quotes job).
delete from portfolio_lots a using portfolio_lots b
  where a.connection_provider = 'schwab' and b.connection_provider = 'schwab'
    and a.user_id = b.user_id and a.account_label is not distinct from b.account_label and a.ticker = b.ticker and a.id > b.id;
create unique index portfolio_lots_schwab_unique on portfolio_lots (user_id, account_label, ticker) where connection_provider = 'schwab';

create or replace function portfolio_lots_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if (select auth.role()) in ('authenticated', 'anon') then
    if new.created_at is distinct from old.created_at then
      raise exception 'created_at is set by the database';
    end if;
    if old.connection_provider is not null and (
      new.ticker is distinct from old.ticker or new.shares is distinct from old.shares or new.cost_basis is distinct from old.cost_basis
      or new.account_label is distinct from old.account_label or new.connection_provider is distinct from old.connection_provider or new.user_id is distinct from old.user_id) then
      raise exception 'synced holdings can only be hidden or shown';
    end if;
    if old.connection_provider is null and new.connection_provider is not null then
      raise exception 'not allowed';
    end if;
  end if;
  return new;
end $$;
