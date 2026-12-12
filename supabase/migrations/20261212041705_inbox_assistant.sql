begin;
set local lock_timeout = '4s';

-- No account row until an administrator starts preview. One lease covers
-- history, each thread, and all claims for this mailbox across invocations.
create table public.inbox_accounts (
  mailbox text primary key check (mailbox=lower(mailbox)),
  mode text not null default 'off' check(mode in ('off','preview','live')),
  generation uuid not null default gen_random_uuid(),
  activated_at timestamptz not null default now(),
  cursor text not null check(cursor ~ '^[0-9]{1,30}$'),
  page text, rebuild text, renewed_at timestamptz, watch_expires timestamptz,
  last_sync timestamptz, preview_verified timestamptz, signal uuid not null default gen_random_uuid(),
  lease uuid, lease_until timestamptz,
  failures integer not null default 0, retry_at timestamptz, issue text
);
create table public.inbox_jobs (
  id uuid primary key default gen_random_uuid(),
  mailbox text not null references public.inbox_accounts(mailbox),
  generation uuid not null, message_id text not null, thread_id text not null,
  unique(mailbox,message_id),
  inquiry_id bigint references public.inquiries(id) on delete set null,
  manual boolean not null default false, candidates bigint[] not null default '{}',
  evidence jsonb not null default '{}', recovery boolean not null default false,
  state text not null default 'pending' check(state in
    ('pending','working','writing','review','skipped','preview','done','drafted','stale')),
  lease uuid, attempts integer not null default 0, retry_at timestamptz not null default now(),
  uncertain boolean not null default false, reason text, draft_id text, cost numeric,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index inbox_jobs_pending on public.inbox_jobs(mailbox,generation,retry_at) where state='pending';
create index inbox_jobs_thread on public.inbox_jobs(mailbox,thread_id,updated_at desc);
create index inbox_jobs_recent on public.inbox_jobs(mailbox,updated_at desc);
create index inbox_jobs_inquiry on public.inbox_jobs(inquiry_id);
create trigger inbox_updated before update on public.inbox_jobs for each row execute function public.set_updated_at();
alter table public.inbox_accounts enable row level security;
alter table public.inbox_accounts force row level security;
alter table public.inbox_jobs enable row level security;
alter table public.inbox_jobs force row level security;
revoke all on public.inbox_accounts, public.inbox_jobs from public,anon,authenticated,service_role;
grant select,insert,update on public.inbox_accounts, public.inbox_jobs to service_role;

-- Ephemeral dirty signals only, never draft content.
create table public.inbox_editors (
  mailbox text references public.inbox_accounts(mailbox), target text, editor uuid,
  expires timestamptz not null, primary key(mailbox,target,editor)
);
alter table public.inbox_editors enable row level security;
alter table public.inbox_editors force row level security;
revoke all on public.inbox_editors from public,anon,authenticated,service_role;
grant select,insert,update,delete on public.inbox_editors to service_role;

create function public.inbox_claim(p_mailbox text,p_lease uuid)
returns setof public.inbox_accounts language sql security invoker set search_path='' as $$
  update public.inbox_accounts set lease=p_lease,lease_until=clock_timestamp()+interval '90 seconds'
  where mailbox=p_mailbox and mode<>'off'
    and (lease_until is null or lease_until<clock_timestamp())
    and (retry_at is null or retry_at<=clock_timestamp())
    and exists(select 1 from public.gmail_credentials where lower(email)=p_mailbox)
  returning *
$$;

create function public.inbox_assert_live(p_job uuid,p_lease uuid) returns void
language plpgsql security invoker set search_path='' as $$
begin
  perform 1 from public.inbox_accounts a join public.inbox_jobs j using(mailbox,generation)
    join public.gmail_credentials g on lower(g.email)=a.mailbox
    where j.id=p_job and a.mode='live' and j.state in ('working','writing')
      and j.lease=p_lease and a.lease=p_lease and a.lease_until>clock_timestamp()
    for share of a;
  if not found then raise exception 'inactive inbox lease'; end if;
end $$;

-- Mark uncertainty durably BEFORE Gmail. An expired writer cannot be
-- automatically replayed, even after a process kill or account change.
create function public.inbox_begin_write(p_job uuid,p_lease uuid) returns void
language plpgsql security invoker set search_path='' as $$
declare j public.inbox_jobs;
begin
  perform public.inbox_assert_live(p_job,p_lease);
  select * into strict j from public.inbox_jobs where id=p_job and state='working'
    and not uncertain and not recovery and inquiry_id is not null for update;
  perform 1 from public.inquiry_follow_ups where inquiry_id=j.inquiry_id for update;
  if exists(select 1 from public.inquiry_follow_ups where inquiry_id=j.inquiry_id and claim_token is not null)
    or exists(select 1 from public.inbox_editors where mailbox=j.mailbox and expires>now()
              and target in ('i:'||j.inquiry_id,'t:'||j.thread_id))
    or exists(select 1 from public.site_settings where key in ('draft_'||j.inquiry_id,'ai_draft_'||j.inquiry_id,
              'original_ai_draft_'||j.inquiry_id,'ai_pricing_profile_'||j.inquiry_id))
    or exists(select 1 from public.inbox_jobs where mailbox=j.mailbox and thread_id=j.thread_id and uncertain)
    then raise exception 'conversation busy'; end if;
  update public.inbox_jobs set state='writing',uncertain=true where id=j.id;
end $$;

create function public.inbox_guard_followup() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.status='drafted' and old.status='skipped' and old.reason='client_replied'
     and new.first_reply_at=old.first_reply_at and exists (
       select 1 from public.inbox_jobs j where j.inquiry_id=new.inquiry_id
         and j.evidence->>'followup_stopped'='true') then
    new.status:='stale';
    new.reason:='client_replied';
    new.stale_at:=clock_timestamp();
    return new;
  end if;
  if exists(select 1 from public.inbox_jobs j join public.inbox_accounts a using(mailbox,generation)
    where j.inquiry_id=new.inquiry_id and j.state='writing' and a.mode='live'
      and a.lease=j.lease and a.lease_until>clock_timestamp()) then return null; end if;
  return new;
end $$;
create trigger inbox_guard_followup before update of claim_token,status on public.inquiry_follow_ups
  for each row when ((new.claim_token is not null and new.claim_token is distinct from old.claim_token)
    or (new.status='drafted' and old.status='skipped' and old.reason='client_replied'))
  execute function public.inbox_guard_followup();

create function public.inbox_disconnect() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if tg_op='DELETE' or lower(old.email) is distinct from lower(new.email) then
    update public.inbox_accounts set mode='off',generation=gen_random_uuid(),lease=null,lease_until=null,
      preview_verified=null,issue='Reconnect Gmail and verify preview.' where mailbox=lower(old.email);
  end if;
  return null;
end $$;
create trigger inbox_disconnect after delete or update of email on public.gmail_credentials
  for each row execute function public.inbox_disconnect();

-- A generation change fences in-flight work, including a concurrent
-- disconnect. Leave unfinished messages visible rather than replay on resume.
create function public.inbox_retire() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.inbox_jobs set state='review',reason=case when uncertain
    then 'Check Gmail for an interrupted draft.' else 'Paused before completion. Review the Gmail thread.' end
  where generation=old.generation and state in ('pending','working','writing');
  return null;
end $$;
revoke all on function public.inbox_retire() from public,anon,authenticated,service_role;
create trigger inbox_retire after update of generation on public.inbox_accounts
  for each row when (old.generation is distinct from new.generation) execute function public.inbox_retire();

-- Runs as the scheduling role only. Dedicated Vault credential, fixed
-- destination. No request or secret read when off.
create function public.inbox_tick() returns void language plpgsql security invoker set search_path='' as $$
declare bearer text;
begin
  if not exists(select 1 from public.inbox_accounts where mode<>'off') then return; end if;
  select decrypted_secret into bearer from vault.decrypted_secrets where name='inbox_worker_secret';
  if length(bearer)>=32 then
    perform net.http_post(url:='https://www.soloxsnaps.com/api/inbox-assistant/worker',
      headers:=jsonb_build_object('Authorization','Bearer '||bearer),body:='{}',timeout_milliseconds:=60000);
  end if;
end $$;
revoke all on function public.inbox_tick(), public.inbox_disconnect(), public.inbox_guard_followup(),
  public.inbox_claim(text,uuid),public.inbox_assert_live(uuid,uuid),public.inbox_begin_write(uuid,uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.inbox_claim(text,uuid),public.inbox_assert_live(uuid,uuid),
  public.inbox_begin_write(uuid,uuid) to service_role;
select cron.schedule('inbox-assistant-tick','*/10 * * * *', 'select public.inbox_tick()');
commit;
