-- Charles Schwab holdings (PLAN 7.5, user pick: the direct Schwab Trader API, read-only).
-- The connection is an oauth_links row (provider 'schwab'); Schwab's sign-in lasts 7 days and
-- can't be extended, so the expiry is stored and the app + frame ask for a reconnect in time.
alter table oauth_links drop constraint oauth_links_provider_check;
alter table oauth_links add constraint oauth_links_provider_check check (provider in ('google', 'microsoft', 'schwab'));
alter table oauth_links add column expires_at timestamptz;

-- Positions are synced into portfolio_lots with connection_provider = 'schwab' (quotes, the frame
-- page and the app all keep working unchanged). While Schwab is connected, only those count on
-- the frame; manually entered holdings stay saved for when it's disconnected.
alter table portfolio_lots add constraint portfolio_lots_provider_check check (connection_provider is null or connection_provider = 'schwab');
create index portfolio_lots_user_provider on portfolio_lots (user_id, connection_provider);

-- Owners may hide a synced holding, but never edit, add or delete synced rows themselves (the sync
-- owns them). Manual rows keep the existing owner_all rights.
drop policy owner_all on portfolio_lots;
create policy owner_read on portfolio_lots for select using (user_id = (select auth.uid()) and (select public.is_invited()));
create policy owner_insert on portfolio_lots for insert with check (user_id = (select auth.uid()) and connection_provider is null and (select public.is_invited()));
create policy owner_update on portfolio_lots for update using (user_id = (select auth.uid()) and (select public.is_invited())) with check (user_id = (select auth.uid()) and (select public.is_invited()));
create policy owner_delete on portfolio_lots for delete using (user_id = (select auth.uid()) and connection_provider is null and (select public.is_invited()));

-- Synced rows: only `hidden` may change from the app.
create or replace function portfolio_lots_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if (select auth.role()) in ('authenticated', 'anon') then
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
create trigger portfolio_lots_guard before update on portfolio_lots for each row execute function portfolio_lots_guard();
