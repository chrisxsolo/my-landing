-- Opt-in schedules; never enroll historical documents when first enabled or resumed.
create table public.client_followup_policies (
  kind text primary key check (kind in ('unsigned_contract','invoice_due','gallery_expiring')),
  enabled boolean not null default false,
  enabled_at timestamptz,
  delay_days integer not null default 3 check (delay_days between 0 and 30),
  interval_days integer not null default 7 check (interval_days between 1 and 30),
  max_sends integer not null default 2 check (max_sends between 1 and 5),
  updated_at timestamptz not null default clock_timestamp()
);
insert into public.client_followup_policies(kind) values ('unsigned_contract'),('invoice_due'),('gallery_expiring');
create table public.client_followup_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null references public.client_followup_policies(kind),
  entity_id uuid not null,
  sequence integer not null check (sequence between 1 and 5),
  status text not null default 'claimed' check (status in ('claimed','sent','skipped','uncertain')),
  claimed_at timestamptz not null default clock_timestamp(),
  finished_at timestamptz,
  outcome text,
  unique(kind,entity_id,sequence)
);
create index client_followup_runs_recent on public.client_followup_runs(claimed_at desc);
alter table public.client_followup_policies enable row level security;
alter table public.client_followup_runs enable row level security;
revoke all on public.client_followup_policies, public.client_followup_runs from public, anon, authenticated;
grant all on public.client_followup_policies, public.client_followup_runs to service_role;

create function public.configure_client_followup(p_kind text,p_enabled boolean,p_delay integer,p_interval integer,p_max integer)
returns void language plpgsql security invoker set search_path=public as $$
begin
  update client_followup_policies set
    enabled_at=case when p_enabled and not enabled then clock_timestamp() else enabled_at end,
    enabled=p_enabled,delay_days=p_delay,interval_days=p_interval,max_sends=p_max,updated_at=clock_timestamp()
  where kind=p_kind;
  if not found then raise exception 'Unknown follow-up policy'; end if;
end; $$;
create function public.claim_client_followup(p_kind text,p_entity uuid,p_started timestamptz,p_due timestamptz,p_version timestamptz)
returns uuid language plpgsql security invoker set search_path=public as $$
declare p client_followup_policies; n integer; last_at timestamptz; result uuid;
begin
  select * into p from client_followup_policies where kind=p_kind for update;
  if not found or not p.enabled or p.enabled_at is null or p_started is null or p_started<p.enabled_at
    or p.updated_at<>p_version or p_due is null or p_due>clock_timestamp() then return null; end if;
  if exists(select 1 from client_followup_runs where kind=p_kind and entity_id=p_entity and status in ('claimed','uncertain')) then return null; end if;
  select count(*),max(coalesce(finished_at,claimed_at)) into n,last_at from client_followup_runs where kind=p_kind and entity_id=p_entity;
  if n>=p.max_sends or (last_at is not null and last_at+make_interval(days=>p.interval_days)>clock_timestamp()) then return null; end if;
  insert into client_followup_runs(kind,entity_id,sequence) values(p_kind,p_entity,n+1) returning id into result;
  return result;
end; $$;
revoke all on function public.configure_client_followup(text,boolean,integer,integer,integer) from public,anon,authenticated;
revoke all on function public.claim_client_followup(text,uuid,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.configure_client_followup(text,boolean,integer,integer,integer) to service_role;
grant execute on function public.claim_client_followup(text,uuid,timestamptz,timestamptz,timestamptz) to service_role;
