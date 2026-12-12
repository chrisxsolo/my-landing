-- New reservations only. No prompt, client, audio or payment data.
set local lock_timeout = '4s';
create table public.site_ai_reservations (
  id uuid primary key default gen_random_uuid(),
  month_start date not null,
  reserved integer not null check (reserved between 1 and 20000000),
  charged integer check (charged between 0 and reserved)
);
create index site_ai_month_idx on public.site_ai_reservations(month_start);
alter table public.site_ai_reservations enable row level security;
alter table public.site_ai_reservations force row level security;
revoke all on public.site_ai_reservations from public, anon, authenticated, service_role;
grant select, insert, update(charged) on public.site_ai_reservations to service_role;

-- Serialize admissions across all processes, routes, retries and providers.
-- Settlement can only decrease committed funds. An interrupted call stays held.
create function public.reserve_site_ai(p_micros integer)
returns uuid language plpgsql volatile security invoker set search_path = '' as $$
declare
  period date;
  reservation uuid;
  used bigint;
  cap constant integer := 20000000;
begin
  if p_micros is null or p_micros not between 1 and cap then return null; end if;
  if current_setting('transaction_isolation') <> 'read committed' then return null; end if;
  perform pg_advisory_xact_lock(hashtextextended('site_ai_reservations', 0));
  period := date_trunc('month', clock_timestamp() at time zone 'America/Los_Angeles')::date;
  select coalesce(sum(coalesce(charged,reserved)),0) into used
    from public.site_ai_reservations where month_start = period;
  if used + p_micros > cap then return null; end if;
  insert into public.site_ai_reservations(month_start,reserved)
    values (period,p_micros) returning id into reservation;
  return reservation;
end;
$$;

create function public.settle_site_ai(p_id uuid, p_micros integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.site_ai_reservations set charged = p_micros
    where id = p_id and charged is null and p_micros between 0 and reserved;
  return found;
end;
$$;

create function public.site_ai_month()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('spent',coalesce(sum(charged),0),
    'held',coalesce(sum(reserved) filter (where charged is null),0))
  from public.site_ai_reservations
  where month_start = date_trunc('month', now() at time zone 'America/Los_Angeles')::date;
$$;

revoke execute on function public.reserve_site_ai(integer),
  public.settle_site_ai(uuid,integer), public.site_ai_month() from public, anon, authenticated;
grant execute on function public.reserve_site_ai(integer),
  public.settle_site_ai(uuid,integer), public.site_ai_month() to service_role;

-- Retain the tighter inbox limit and its existing permission grants.
create or replace function public.inbox_month_spend(p_rates jsonb)
returns numeric language sql stable security invoker set search_path = '' as $$
  with usage_rows as (
    select u.*, p_rates -> u.model as rate
    from public.ai_email_usage u
    where created_at >= date_trunc('month', now(), 'America/Los_Angeles')
  ), costs as (
    select (input_tokens * (rate ->> 'inputPerMTokUsd')::numeric
          + output_tokens * (rate ->> 'outputPerMTokUsd')::numeric
          + cache_creation_input_tokens * (rate ->> 'cacheWritePerMTokUsd')::numeric
          + cache_read_input_tokens * (rate ->> 'cacheReadPerMTokUsd')::numeric) / 1000000 as usd
    from usage_rows
  )
  select case when count(*) = count(usd) and coalesce(min(usd),0) >= 0
    then coalesce(sum(usd),0) + (
      select coalesce(sum(reserved),0) from public.inbox_reservations
      where settled_at is null and created_at >= date_trunc('month', now(), 'America/Los_Angeles')
    ) end
  from costs;
$$;

create or replace function public.inbox_reserve(
  p_job uuid, p_lease uuid, p_mailbox text, p_message text, p_thread text,
  p_model text, p_amount numeric, p_limit numeric, p_rates jsonb
) returns boolean language plpgsql security invoker set search_path = '' as $$
declare spent numeric;
begin
  perform pg_advisory_xact_lock(hashtextextended('inbox_email_ai_budget',0));
  perform public.inbox_assert_live(p_job,p_lease);
  if not exists (
    select 1 from public.inbox_jobs where id = p_job and state = 'working'
      and mailbox = p_mailbox and message_id = p_message and thread_id = p_thread
  ) then return false; end if;

  spent := public.inbox_month_spend(p_rates);
  if spent is null or p_amount is null or p_amount <= 0 or p_limit is null
     or p_rates -> p_model is null or spent + p_amount > least(p_limit,5)
     or exists (select 1 from public.inbox_reservations r join public.inbox_jobs j on j.id=r.job_id
                  where r.settled_at is null and r.created_at >= date_trunc('month', now(), 'America/Los_Angeles')
                  and (j.state <> 'working' or r.created_at < now() - interval '2 minutes'))
  then return false; end if;

  insert into public.inbox_reservations(job_id,model,reserved)
  values (p_job,p_model,p_amount) on conflict do nothing;
  return found;
end;
$$;
