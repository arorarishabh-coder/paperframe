-- prd-qa (7.4 P1): a hard monthly cap on paid API calls, shared by every caller (job, Settings checks).
-- Google gives 5,000 free TRAFFIC_AWARE route calls a month; we stop at 4,800 so nothing is ever billed.
create table api_usage (
  month text not null,          -- 'YYYY-MM' (UTC)
  sku text not null,            -- e.g. 'routes-pro'
  calls int not null default 0,
  primary key (month, sku)
);
alter table api_usage enable row level security;   -- server only
revoke all on api_usage from anon, authenticated;

-- Atomically take one call from this month's budget. Returns false (and takes nothing) once the cap is hit.
create or replace function public.use_api(p_sku text, p_cap int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m text := to_char(now() at time zone 'utc', 'YYYY-MM'); n int;
begin
  insert into public.api_usage (month, sku, calls) values (m, p_sku, 0) on conflict (month, sku) do nothing;
  update public.api_usage set calls = calls + 1 where month = m and sku = p_sku and calls < p_cap returning calls into n;
  return n is not null;
end $$;
revoke all on function public.use_api(text, int) from public, anon, authenticated;
