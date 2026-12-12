begin;
set local lock_timeout = '4s';

-- The existing manual usage writer and settlement RPC both use this sequence.
grant usage on sequence public.ai_email_usage_id_seq to service_role;

-- One paid generation at most per inbox job, including across retries and lost
-- responses. A reservation remains in place until usage is durably recorded.
create table public.inbox_reservations (
  job_id uuid primary key references public.inbox_jobs(id),
  model text not null,
  reserved numeric not null check (reserved > 0 and reserved <= 5),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
alter table public.inbox_reservations enable row level security;
alter table public.inbox_reservations force row level security;
revoke all on public.inbox_reservations from public, anon, authenticated, service_role;
grant select, insert, update on public.inbox_reservations to service_role;

-- Compute on the server, without the REST row cap. The caller passes the same
-- rate card as the manual email dashboard. An unknown model means NO estimate.
create function public.inbox_month_spend(p_rates jsonb)
returns numeric language sql stable security invoker set search_path = '' as $$
  with usage_rows as (
    select u.*, p_rates -> u.model as rate
    from public.ai_email_usage u
    where created_at >= date_trunc('month', now(), 'UTC')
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
      where settled_at is null and created_at >= date_trunc('month', now(), 'UTC')
    ) end
  from costs;
$$;

create function public.inbox_reserve(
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
                  where r.settled_at is null and r.created_at >= date_trunc('month', now(), 'UTC')
                  and (j.state <> 'working' or r.created_at < now() - interval '2 minutes'))
  then return false; end if;

  insert into public.inbox_reservations(job_id,model,reserved)
  values (p_job,p_model,p_amount) on conflict do nothing;
  return found;
end;
$$;

-- Settlement must still record a call if the owner has paused processing or
-- the lease expired in the meantime. This never grants a Gmail write.
create function public.inbox_settle(p_job uuid, p_cost numeric, p_usage jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare started timestamptz;
begin
  perform pg_advisory_xact_lock(hashtextextended('inbox_email_ai_budget',0));
  update public.inbox_reservations set settled_at = now()
    where job_id = p_job and settled_at is null and model = p_usage ->> 'model'
      and p_cost >= 0
    returning created_at into started;
  if not found then return false; end if;

  insert into public.ai_email_usage (
    created_at, operation, model, input_tokens, output_tokens,
    cache_creation_input_tokens, cache_read_input_tokens, duration_ms
  ) values (
    started, 'generate', p_usage ->> 'model', (p_usage ->> 'input_tokens')::int,
    (p_usage ->> 'output_tokens')::int, (p_usage ->> 'cache_creation_input_tokens')::int,
    (p_usage ->> 'cache_read_input_tokens')::int, (p_usage ->> 'duration_ms')::int
  );
  update public.inbox_jobs set cost = p_cost where id = p_job;
  return true;
end;
$$;

revoke execute on function public.inbox_month_spend(jsonb),
  public.inbox_reserve(uuid,uuid,text,text,text,text,numeric,numeric,jsonb),
  public.inbox_settle(uuid,numeric,jsonb) from public, anon, authenticated;
grant execute on function public.inbox_month_spend(jsonb),
  public.inbox_reserve(uuid,uuid,text,text,text,text,numeric,numeric,jsonb),
  public.inbox_settle(uuid,numeric,jsonb) to service_role;

-- Only a confirmed rejection (HTTP 429) or cancellation BEFORE dispatch can
-- release an unused reservation. A timeout is never evidence of rejection.
grant delete on public.inbox_reservations to service_role;
create function public.inbox_release_unused(p_job uuid,p_lease uuid)
returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('inbox_email_ai_budget',0));
  delete from public.inbox_reservations r
    using public.inbox_jobs j where j.id = p_job and j.lease = p_lease
      and j.id = r.job_id and r.settled_at is null;
  return found;
end;
$$;
revoke execute on function public.inbox_release_unused(uuid,uuid) from public, anon, authenticated;
grant execute on function public.inbox_release_unused(uuid,uuid) to service_role;
commit;
