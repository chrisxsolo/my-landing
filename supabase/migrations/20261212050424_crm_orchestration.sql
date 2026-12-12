begin;
set local lock_timeout = '4s';

-- One studio. Never put message bodies, prompts, addresses or document links in these tables.
create table public.crm_controls (
  singleton boolean primary key default true check(singleton),
  generation uuid not null default gen_random_uuid(), paused boolean not null default true,
  disabled text[] not null default '{}' check(disabled <@ array['booking','invoice','contract','gallery']),
  heartbeat timestamptz, last_success timestamptz
);
insert into public.crm_controls default values;
create table public.crm_jobs (
  id uuid primary key default gen_random_uuid(),
  inbox_id uuid not null references public.inbox_jobs(id),
  inquiry_id bigint references public.inquiries(id) on delete set null,
  version integer not null default 1 check(version=1),
  origin text not null default 'inbox' check(origin in ('inbox','shadow')),
  unique(inbox_id,version,origin),
  mode text not null check(mode in ('shadow','review','prepare') and (origin='inbox' or mode='shadow')),
  generation uuid not null, expected_revision integer not null check(expected_revision>=0),
  input_hash text not null, source_hash text, decision jsonb check(octet_length(decision::text)<2048),
  state text not null default 'queued' check(state in ('queued','running','retry_wait','needs_review','succeeded','failed','stale','cancelled')),
  reason text check(reason ~ '^[a-z_]{1,40}$'), attempts int not null default 0 check(attempts between 0 and 4),
  correct boolean,
  model text, prompt_version integer, reserved numeric check(reserved>0), model_at timestamptz,
  cost numeric check(cost>0), usage jsonb check(octet_length(usage::text)<512),
  lease uuid, lease_until timestamptz, retry_at timestamptz not null default now(),
  created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz,
  check ((state='running')=(lease is not null) and (state='running')=(lease_until is not null))
);
create index crm_pending on public.crm_jobs(retry_at,created_at) where state in ('queued','retry_wait','running');
create index crm_meter on public.crm_jobs(model_at) where reserved is not null;
create index crm_recent on public.crm_jobs(created_at desc,id);
create index crm_inquiry on public.crm_jobs(inquiry_id,created_at desc);
create table public.crm_events (
  id uuid primary key default gen_random_uuid(), job_id uuid references public.crm_jobs(id) on delete cascade,
  at timestamptz not null default clock_timestamp(), event text not null, reason text, attempt smallint, control jsonb
);
create index crm_timeline on public.crm_events(job_id,at);
alter table public.crm_jobs enable row level security;
alter table public.crm_controls enable row level security;
alter table public.crm_events enable row level security;
alter table public.crm_jobs force row level security;
alter table public.crm_controls force row level security;
alter table public.crm_events force row level security;
revoke all on public.crm_controls,public.crm_jobs,public.crm_events from public,anon,authenticated,service_role;
grant select,update on public.crm_controls to service_role;
grant select,insert,update on public.crm_jobs to service_role;
grant select,insert on public.crm_events to service_role;

create function public.crm_log() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  insert into public.crm_events(job_id,event,reason,attempt) values(new.id,new.state,new.reason,new.attempts);
  return null;
end $$;
create trigger crm_log after insert or update of state on public.crm_jobs for each row execute function public.crm_log();

create function public.crm_input(q public.inquiries) returns text language sql stable security invoker set search_path='' set timezone='UTC' as $$
  select encode(sha256(convert_to(jsonb_build_array(q.id,q.name,q.email,q.phone,q.session_date,q.location,q.people,
    q.date_in_mind,q.booking_confirmed,q.payment_status,q.deposit_paid_at,q.invoice_sent_at,q.contract_sent_at,q.gallery_delivered_at,
    q.session_type,q.school,q.preferred_time,q.status,q.last_message_at,q.gmail_thread_ids,q.created_at)::text,'UTF8')),'hex')
$$;

-- A failed enqueue rolls back reconciliation. Gmail history remains owned by the inbox.
create function public.crm_handoff(p_job uuid,p_lease uuid,p_inquiry bigint,p_expected jsonb,p_patch jsonb,p_refs text[],p_mode text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare c public.crm_controls; j public.inbox_jobs; q public.inquiries;
begin
  -- Consistent order with finish: account, controls, inbox job, inquiry, approval.
  perform public.inbox_assert_live(p_job,p_lease);
  select * into strict c from public.crm_controls for share;
  if not public.inbox_apply_evidence(p_job,p_lease,p_inquiry,p_expected,p_patch,p_refs) then return false; end if;
  select * into strict j from public.inbox_jobs where id=p_job;
  if c.paused or j.recovery or j.uncertain or j.state<>'working' then return true; end if;
  select * into strict q from public.inquiries where id=p_inquiry;
  if j.inquiry_id is distinct from p_inquiry or not ('gmail:'||j.message_id=any(p_refs))
    or not (j.thread_id=any(q.gmail_thread_ids)) then raise exception 'crm_identity'; end if;
  insert into public.crm_jobs(inbox_id,inquiry_id,generation,expected_revision,input_hash,mode,state,reason)
  values(j.id,q.id,c.generation,coalesce((select revision from public.booking_approvals where inquiry_id=q.id),0),
    public.crm_input(q),p_mode,case when 'booking'=any(c.disabled) then 'needs_review' else 'queued' end,
    case when 'booking'=any(c.disabled) then 'role_disabled' end)
  on conflict(inbox_id,version,origin) do nothing;
  return true;
end $$;

-- A new Gmail generation must retire work even if the scheduler stops running.
create function public.crm_retire() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  update public.crm_jobs w set state='cancelled',reason='inbox_paused',lease=null,lease_until=null,finished_at=clock_timestamp()
  from public.inbox_jobs i where w.inbox_id=i.id and i.generation=old.generation
    and w.state in ('queued','running','retry_wait');
  return null;
end $$;
create trigger crm_retire after update of generation on public.inbox_accounts for each row
  when (old.generation is distinct from new.generation) execute function public.crm_retire();

create function public.crm_claim(p_mailbox text,p_lease uuid)
returns setof public.crm_jobs language plpgsql security invoker set search_path='' as $$
declare c public.crm_controls; a public.inbox_accounts; target uuid;
begin
  select * into a from public.inbox_accounts where mailbox=p_mailbox and mode='live'
    and rebuild is null and page is null and issue is null
    and exists(select 1 from public.gmail_credentials where lower(email)=p_mailbox) for share;
  if not found then return; end if;
  update public.crm_controls set heartbeat=clock_timestamp() where not paused returning * into c;
  if not found or 'booking'=any(c.disabled) then return; end if;
  update public.crm_jobs set state='failed',reason='exhausted',lease=null,lease_until=null,finished_at=clock_timestamp()
    where state='running' and lease_until<=clock_timestamp() and attempts>=4;
  select w.id into target from public.crm_jobs w join public.inbox_jobs i on i.id=w.inbox_id
    where i.generation=a.generation and i.mailbox=p_mailbox and w.generation=c.generation and w.attempts<4
    and ((w.state in ('queued','retry_wait') and w.retry_at<=clock_timestamp())
      or (w.state='running' and w.lease_until<=clock_timestamp()))
    order by w.retry_at,w.created_at limit 1 for update of w skip locked;
  if target is null then
    update public.crm_controls set last_success=clock_timestamp() where singleton;
    return;
  end if;
  -- Reject changed identity or owner edits before any external read. Repeat at commit.
  update public.crm_jobs w set state='stale',reason='revision',lease=null,lease_until=null,finished_at=clock_timestamp()
    where id=target and (not exists(select 1 from public.inquiries q where q.id=w.inquiry_id and public.crm_input(q)=w.input_hash)
      or w.expected_revision<>coalesce((select revision from public.booking_approvals where inquiry_id=w.inquiry_id),0));
  if found then return; end if;
  return query update public.crm_jobs set lease=p_lease,lease_until=clock_timestamp()+interval '55 seconds',
    attempts=attempts+1,state='running',started_at=clock_timestamp(),reason=null where id=target returning *;
end $$;

-- Keep source and the existing native save in the same transaction as the job result.
create schema if not exists crm_internal;
revoke all on schema crm_internal from public,anon,authenticated;
grant usage on schema crm_internal to service_role;
create function crm_internal.crm_record(w public.crm_jobs,q public.inquiries,a public.booking_approvals,r jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare
  s jsonb:=r->'source'; payload jsonb:=r->'payload'; email text:=lower(btrim(q.email));
  review_note text:='Check Gmail and booking details ('||replace(r->>'reason','_',' ')||').';
  i public.inbox_jobs;
begin
  select * into strict i from public.inbox_jobs where id=w.inbox_id;
  if w.mode='shadow' or s->>'email' is distinct from email or s->>'account' is distinct from i.mailbox
    or (s->>'hash' ~ '^[a-f0-9]{64}$') is not true or (jsonb_array_length(s->'evidence') between 1 and 2) is not true
    or (i.evidence->'sources' ? ('gmail:'||i.message_id)) is not true
    or s#>>'{evidence,-1,id}' is distinct from i.message_id or s#>>'{evidence,-1,threadId}' is distinct from i.thread_id
    or (a.id is not null and a.recipient is distinct from email) then raise exception 'crm_identity'; end if;
  if payload is not null then
    if q.booking_confirmed or q.deposit_paid_at is not null or coalesce(q.payment_status,'unpaid')<>'unpaid'
      or q.invoice_sent_at is not null or q.contract_sent_at is not null or q.gallery_delivered_at is not null
      or exists(select 1 from public.client_galleries g where g.inquiry_id=q.id or lower(btrim(g.client_email))=lower(btrim(q.email)))
      or exists(select 1 from public.client_sessions cs where lower(btrim(cs.client_email))=lower(btrim(q.email)))
      then raise exception 'bundle_existing_documents'; end if;
    perform 1 from public.contract_templates t where t.id=(payload#>>'{review,contract,template_id}')::uuid
      and t.version=(payload#>>'{review,contract,template_version}')::integer and t.archived_at is null
      and t.body=payload#>>'{review,contract,body}' and t.countersign_required=(payload#>>'{review,contract,countersign_required}')::boolean
      for share;
    if not found then raise exception 'crm_template_changed'; end if;
    if w.mode<>'prepare' or a.facts is not null or a.intent is not null or a.preparation_id is not null
      or r#>>'{decision,method}' is distinct from 'deterministic' or w.reserved is not null
      or r->>'reason' is distinct from 'prepared' or s->>'status' is distinct from 'agreed'
      or r#>>'{decision,offer}' is distinct from s#>>'{evidence,0,id}'
      or r#>>'{decision,acceptance}' is distinct from i.message_id or s#>>'{evidence,0,id}'=i.message_id
      or (i.evidence->'sources' ? ('gmail:'|| (s#>>'{evidence,0,id}'))) is not true
      or (select count(*) from jsonb_array_elements_text(i.evidence->'sources') x(ref) where ref like 'gmail:%')<>2
      or s#>>'{evidence,0,direction}' is distinct from 'photographer' or s#>>'{evidence,1,direction}' is distinct from 'client'
      or s#>>'{evidence,0,threadId}' is distinct from i.thread_id or r#>>'{decision,agreement}' is distinct from 'agreed'
      or (payload->'facts' @> (s->'candidate')) is not true or payload->>'actor' is distinct from 'sync'
      or (s->>'quoted' is not null and s->>'quoted' is distinct from payload->>'total')
      or payload#>>'{gallery,privacy}' is distinct from 'client_only' or payload#>>'{gallery,expires_at}' is not null
      or exists(select 1 from public.inquiries other where other.id<>q.id and lower(btrim(other.email))=lower(btrim(q.email)))
      then raise exception 'crm_preflight'; end if;
    if a.id is null then
      insert into public.booking_approvals(inquiry_id,recipient,source,synced_at) values(q.id,email,s,now());
    else
      update public.booking_approvals set source=s,synced_at=now() where id=a.id;
    end if;
    perform public.save_booking_review(q.id,greatest(w.expected_revision,1),payload);
  elsif a.id is null then
    insert into public.booking_approvals(inquiry_id,recipient,source,problem,synced_at) values(q.id,email,s,review_note,now());
  elsif a.state not in ('sending','unknown') then
    update public.booking_approvals set source=s,synced_at=now(),updated_at=now(),problem=review_note,
      revision=revision+1,state=case when intent is null then 'review' else state end where id=a.id;
  end if;
end $$;

create function public.crm_finish(p_id uuid,p_lease uuid,p_result jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  w public.crm_jobs; c public.crm_controls; a public.booking_approvals; q public.inquiries; i public.inbox_jobs;
  outcome text:=p_result->>'state'; why text:=p_result->>'reason';
begin
  select j.* into i from public.inbox_jobs j join public.inbox_accounts b using(mailbox,generation)
    join public.crm_jobs job on job.inbox_id=j.id where job.id=p_id and b.mode='live'
    and b.rebuild is null and b.page is null and b.issue is null
    and exists(select 1 from public.gmail_credentials where lower(email)=b.mailbox) for share of b;
  if not found then return false; end if;
  select * into strict c from public.crm_controls for update;
  select j.* into strict i from public.inbox_jobs j where j.id=i.id for share;
  select * into w from public.crm_jobs where id=p_id and state='running' and lease=p_lease and generation=c.generation
    and lease_until>clock_timestamp() for update;
  if not found or c.paused or 'booking'=any(c.disabled) then return false; end if;
  if outcome not in ('succeeded','needs_review','retry_wait','failed','stale') or why is null
    or (p_result ? 'source' and not (p_result ? 'payload') and
      (outcome<>'needs_review' or p_result#>>'{source,status}'='agreed'))
    or (p_result ? 'payload' and (cardinality(c.disabled)>0 or outcome<>'succeeded' or not (p_result ? 'source')))
    then raise exception 'crm_invalid_result'; end if;
  select * into q from public.inquiries where id=w.inquiry_id for update;
  select * into a from public.booking_approvals where inquiry_id=w.inquiry_id for update;
  if q.id is null or w.input_hash<>public.crm_input(q) or w.expected_revision<>coalesce(a.revision,0)
     or i.inquiry_id is distinct from q.id or i.recovery or i.uncertain or not (i.thread_id=any(q.gmail_thread_ids))
     or q.status in ('archived','not_interested','manual') then
    outcome:='stale'; why:='revision';
  elsif outcome='retry_wait' and w.attempts>=4 then
    outcome:='failed'; why:='exhausted';
  elsif p_result ? 'source' then
    perform crm_internal.crm_record(w,q,a,p_result);
  end if;
  update public.crm_jobs set state=outcome,reason=why,decision=p_result->'decision',source_hash=p_result#>>'{source,hash}',
    lease=null,lease_until=null,retry_at=clock_timestamp()+make_interval(secs=>30*power(2,w.attempts)+random()*15),
    finished_at=case when outcome<>'retry_wait' then clock_timestamp() end where id=w.id;
  if w.lease_until<=clock_timestamp() then raise exception 'crm_expired'; end if;
  if outcome in ('succeeded','needs_review') then
    update public.crm_controls set last_success=clock_timestamp() where singleton;
  end if;
  return true;
end $$;

create function public.crm_control(p_action jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  cmd text:=p_action->>'action'; role_id text:=p_action->>'role';
  c public.crm_controls; w public.crm_jobs; i public.inbox_jobs; q public.inquiries;
begin
  select * into strict c from public.crm_controls for update;
  if cmd='pause' or (cmd='role' and role_id in ('booking','invoice','contract','gallery')) then
    update public.crm_controls set generation=gen_random_uuid(),
      paused=case when cmd='pause' then (p_action->>'paused')::boolean else paused end,
      disabled=case when cmd='pause' then disabled when (p_action->>'enabled')::boolean then array_remove(disabled,role_id)
        else array_append(array_remove(disabled,role_id),role_id) end
      where singleton;
    update public.crm_jobs set state='cancelled',reason='settings_changed',lease=null,lease_until=null,finished_at=clock_timestamp()
      where state in ('queued','running','retry_wait');
  elsif cmd='label' and jsonb_typeof(p_action->'correct')='boolean' then
    update public.crm_jobs j set correct=(p_action->>'correct')::boolean
      from public.inbox_jobs src, public.booking_approvals a
      where j.id=(p_action->>'id')::uuid and j.origin='inbox' and j.state in ('succeeded','needs_review')
        and src.id=j.inbox_id and src.mailbox=p_action->>'mailbox' and src.inquiry_id=j.inquiry_id
        and a.inquiry_id=j.inquiry_id and a.source->>'hash'=j.source_hash and a.source ? 'candidate'
        and j.decision is not null returning j.* into w;
    if not found then return false; end if;
  elsif cmd in ('retry','shadow') and not c.paused and not ('booking'=any(c.disabled)) then
    select * into w from public.crm_jobs where id=(p_action->>'id')::uuid and origin='inbox'
      and state not in ('queued','running','retry_wait') for update;
    if not found then return false; end if;
    select j.* into i from public.inbox_jobs j join public.inbox_accounts a using(mailbox,generation)
      where j.id=w.inbox_id and j.inquiry_id=w.inquiry_id and not j.recovery and not j.uncertain and a.mode='live'
        and j.mailbox=p_action->>'mailbox' and exists(select 1 from public.gmail_credentials g where lower(g.email)=j.mailbox);
    if not found then return false; end if;
    select * into strict q from public.inquiries where id=w.inquiry_id;
    if cmd='shadow' then
      insert into public.crm_jobs(inbox_id,inquiry_id,origin,mode,generation,input_hash,expected_revision)
      values(i.id,q.id,'shadow','shadow',c.generation,public.crm_input(q),
        coalesce((select revision from public.booking_approvals where inquiry_id=q.id),0))
      on conflict(inbox_id,version,origin) do nothing;
      if not found then return false; end if;
    elsif w.state in ('failed','cancelled') and public.crm_input(q)=w.input_hash and
      w.expected_revision=coalesce((select revision from public.booking_approvals where inquiry_id=q.id),0) then
      update public.crm_jobs set state='queued',generation=c.generation,reason='manual_retry',attempts=0,
        retry_at=clock_timestamp(),finished_at=null,started_at=null,decision=null,source_hash=null where id=w.id;
    else return false; end if;
  else return false; end if;
  insert into public.crm_events(job_id,event,control) values(w.id,cmd,p_action-'mailbox');
  return true;
end $$;

-- Extraction uses a separate, explicit daily allowance. One outstanding call studio-wide.
create function public.crm_reserve(p_id uuid,p_lease uuid,p_amount numeric,p_model text,p_limit numeric)
returns boolean language plpgsql security invoker set search_path='' as $$
declare spent numeric;
begin
  if p_amount is null or p_amount<=0 or p_limit is null or p_limit<=0 or nullif(p_model,'') is null then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('crm_extraction_budget',0));
  perform 1 from public.crm_controls where not paused and not ('booking'=any(disabled)) for share;
  if not found or exists(select 1 from public.crm_jobs where reserved is not null and cost is null) then return false; end if;
  select coalesce(sum(cost),0) into spent from public.crm_jobs where model_at>=date_trunc('day',now(),'America/Los_Angeles');
  if spent+p_amount>p_limit then return false; end if;
  update public.crm_jobs w set model=p_model,model_at=clock_timestamp(),reserved=p_amount,prompt_version=1
    from public.inbox_jobs i join public.inbox_accounts a using(mailbox,generation)
    where w.id=p_id and i.id=w.inbox_id and i.inquiry_id=w.inquiry_id and not i.uncertain and not i.recovery
      and a.mode='live' and w.origin='inbox' and w.mode<>'shadow' and w.state='running' and w.reserved is null
      and w.generation=(select generation from public.crm_controls) and w.lease=p_lease
      and w.lease_until>clock_timestamp()+interval '21 seconds'
      and not exists(select 1 from public.booking_approvals where inquiry_id=w.inquiry_id)
      and exists(select 1 from public.inquiries q where q.id=w.inquiry_id and public.crm_input(q)=w.input_hash);
  return found;
end $$;

-- Accounting only, even if a pause invalidated the worker during the model call.
create function public.crm_settle(p_id uuid,p_cost numeric,p_usage jsonb)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
  update public.crm_jobs set cost=p_cost,usage=p_usage where id=p_id and reserved is not null and cost is null
    and p_cost>0 and p_cost<=reserved and p_usage ?& array['input_tokens','output_tokens','duration_ms'];
  return found;
end $$;

create function public.crm_summary(p_mailbox text) returns jsonb
language sql stable security invoker set search_path='' as $$
  with runs as (
    select w.*,i.uncertain,i.cost as email_cost,w.created_at>=now()-interval '7 days' as recent,
      extract(epoch from w.finished_at-w.started_at) as seconds
    from public.crm_jobs w join public.inbox_jobs i on i.id=w.inbox_id where i.mailbox=p_mailbox
  )
  select jsonb_build_object(
    'pending',count(*) filter(where state in ('queued','running','retry_wait')),
    'review',count(*) filter(where state='needs_review'),
    'failed',count(*) filter(where state='failed'),
    'unknown',(select count(*) from public.inbox_jobs where mailbox=p_mailbox and uncertain),
    'recent',count(*) filter(where recent),
    'recentFailed',count(*) filter(where recent and state='failed'),
    'labeled',count(correct) filter(where recent),
    'correct',count(*) filter(where recent and correct),
    'flagged',count(*) filter(where recent and state='needs_review'),
    'stale',count(*) filter(where recent and state='stale'),
    'decisions',(select jsonb_object_agg(k,n) from (select decision->>'agreement' k,count(*) n from runs
       where recent and decision->>'agreement' is not null group by 1) d),
    'reasons',(select jsonb_object_agg(k,n) from (select reason k,count(*) n from runs
       where recent and state='needs_review' and reason is not null group by 1) d),
    'evaluated',count(*) filter(where recent and decision is not null),
    'prepared',count(*) filter(where recent and reason='prepared'),
    'unchanged',count(*) filter(where recent and reason='unchanged'),
    'extractCalls',count(*) filter(where recent and reserved is not null),
    'extractHeld',count(*) filter(where reserved is not null and cost is null),
    'extractSpend',coalesce(sum(coalesce(cost,reserved)) filter(where model_at>=date_trunc('day',now(),'America/Los_Angeles')),0),
    'replies',count(distinct inbox_id) filter(where recent and email_cost is not null and origin='inbox'),
    'median',percentile_cont(0.5) within group(order by seconds) filter(where recent),
    'p95',percentile_cont(0.95) within group(order by seconds) filter(where recent))
  from runs
$$;
revoke all on function public.crm_reserve(uuid,uuid,numeric,text,numeric),public.crm_settle(uuid,numeric,jsonb),public.crm_summary(text),public.crm_log(),public.crm_retire(),public.crm_input(public.inquiries),
  public.crm_handoff(uuid,uuid,bigint,jsonb,jsonb,text[],text),public.crm_claim(text,uuid),
  crm_internal.crm_record(public.crm_jobs,public.inquiries,public.booking_approvals,jsonb),
  public.crm_finish(uuid,uuid,jsonb),public.crm_control(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.crm_reserve(uuid,uuid,numeric,text,numeric),public.crm_settle(uuid,numeric,jsonb),public.crm_summary(text),public.crm_input(public.inquiries),
  public.crm_handoff(uuid,uuid,bigint,jsonb,jsonb,text[],text),public.crm_claim(text,uuid),
  crm_internal.crm_record(public.crm_jobs,public.inquiries,public.booking_approvals,jsonb),
  public.crm_finish(uuid,uuid,jsonb),public.crm_control(jsonb) to service_role;
commit;
