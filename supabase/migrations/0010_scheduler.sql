-- 0010: the 5-minute job scheduler runs inside Supabase (user decision 2026-09-29).
-- A private GitHub repo's scheduled runs would use ~8,600 of the 2,000 free Actions minutes a month,
-- so pg_cron fires every 5 minutes and pg_net POSTs to /api/jobs/tick. The tick decides what's due.
--
-- The app URL and CRON_SECRET live in Vault (encrypted), never in this file:
--   cd web && npm run db:scheduler -- https://paperframe-ten.vercel.app
-- Until both are set, the job runs but does nothing.

create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- Not exposed through the API: only the database owner (and pg_cron, running as it) can use it.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.call_tick() returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  app_url text;
  secret text;
begin
  select decrypted_secret into app_url from vault.decrypted_secrets where name = 'paperframe_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'paperframe_cron_secret';
  if app_url is null or secret is null then
    raise log 'paperframe tick skipped: run npm run db:scheduler to set the URL and secret';
    return null;
  end if;
  -- Asynchronous: returns a request id at once; the response lands in net._http_response.
  -- 300 s matches the route's maxDuration (the first news run of the day can take a minute).
  return net.http_post(
    url := rtrim(app_url, '/') || '/api/jobs/tick',
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret, 'Content-Type', 'application/json'),
    body := '{}'::jsonb,
    timeout_milliseconds := 300000
  );
end
$$;
revoke all on function private.call_tick() from public, anon, authenticated;

-- Note: Supabase makes pg_net's functions executable by PUBLIC (owned by supabase_admin; `postgres`
-- can't revoke that). App users still can't call them: the API only serves the public schema.
-- rls-check verifies that at the API (net, private, vault and cron all refused).

-- Re-running with the same name updates the job instead of adding a second one.
select cron.schedule('paperframe-tick', '*/5 * * * *', 'select private.call_tick()');
