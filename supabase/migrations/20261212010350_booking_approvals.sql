begin;
set local lock_timeout = '4s';
-- One workflow per CRM inquiry. The preparation's own revision belongs to the questionnaire.
create table public.booking_approvals (
  id uuid primary key default gen_random_uuid(),
  inquiry_id bigint unique references public.inquiries on delete set null,
  preparation_id uuid unique references public.booking_preparations,
  invoice_id uuid unique references public.invoices, contract_id uuid unique references public.contracts,
  gallery_id uuid unique references public.client_galleries on delete set null,
  revision integer not null default 1, facts jsonb, source jsonb,
  state text not null default 'review' check (state in ('review','ready','sending','unknown','failed','accepted')),
  problem text not null default '', synced_at timestamptz, updated_at timestamptz not null default now(),
  recipient text not null, start_at timestamptz, end_at timestamptz, total integer, deposit integer,
  rate_snapshot jsonb, digest text, document_hash text, intent uuid unique, approved_at timestamptz, attempts integer not null default 0,
  issue_date date, gmail_id text, approved_snapshot jsonb, created_at timestamptz not null default now()
);
create index booking_approvals_queue on public.booking_approvals(state,start_at);
create table public.booking_approval_events (
  id bigint generated always as identity primary key, booking_id uuid not null references public.booking_approvals,
  revision integer not null, state text not null, at timestamptz not null default clock_timestamp(),
  facts jsonb, rate_snapshot jsonb, source_hash text, problem text, intent uuid, actor text not null
);
create index booking_approval_history on public.booking_approval_events(booking_id, revision);
alter table public.booking_approvals enable row level security;
alter table public.booking_approval_events enable row level security;
revoke all on public.booking_approvals, public.booking_approval_events from public,anon,authenticated,service_role;
grant select,insert,update on public.booking_approvals to service_role;
grant select,insert on public.booking_approval_events to service_role;

-- Compact operational summary. Exclude message excerpts and private notes.
create view public.booking_approval_queue with (security_invoker=true) as
select a.inquiry_id,a.state,a.problem,a.total,a.deposit,a.updated_at,a.start_at,
  case when a.facts is not null then jsonb_build_object('name',a.facts->>'name','packageKey',a.facts->>'packageKey',
    'date',a.facts->>'date','time',a.facts->>'time','location',a.facts->>'location') end as facts,
  jsonb_build_object('name',q.name,'session_type',q.session_type,'session_date',q.session_date,'location',q.location) as inquiries,
  case when c.completed_at is not null then 'completed' when c.client_signed_at is not null then 'signed' else c.status end as agreement,
  i.status as invoice,public.invoice_paid_cents(i.id) as paid,g.status as gallery,s.current_status as session
from public.booking_approvals a join public.inquiries q on q.id=a.inquiry_id
left join public.invoices i on i.id=a.invoice_id left join public.contracts c on c.id=a.contract_id
left join public.client_galleries g on g.id=a.gallery_id left join public.client_sessions s on s.id=i.client_session_id;
revoke all on public.booking_approval_queue from public,anon,authenticated;
grant select on public.booking_approval_queue to service_role;

create function public.audit_booking_approval() returns trigger language plpgsql set search_path=public as $$
begin
  insert into booking_approval_events(booking_id,revision,state,facts,rate_snapshot,source_hash,problem,intent,actor)
  values(new.id,new.revision,new.state,new.facts,new.rate_snapshot,new.source->>'hash',new.problem,new.intent,
    coalesce(nullif(current_setting('booking.actor',true),''),'sync'));
  return new;
end $$;
create trigger booking_audit after insert or update of revision,state on public.booking_approvals
for each row execute function public.audit_booking_approval();

-- Keep the native editors available for standalone work. A managed draft has one writer.
create function public.guard_booking_document() returns trigger language plpgsql set search_path=public as $$
declare a booking_approvals;
begin
  if tg_table_name='invoices' then select * into a from booking_approvals where invoice_id=old.id;
  else select * into a from booking_approvals where contract_id=old.id; end if;
  if not found or current_setting('booking.writer',true)=a.id::text then return new; end if;
  if new.revision<>old.revision or (old.status='draft' and new is distinct from old) then
    raise exception 'booking_managed';
  end if;
  return new;
end $$;
create trigger booking_invoice_guard before update on public.invoices for each row execute function public.guard_booking_document();
create trigger booking_contract_guard before update on public.contracts for each row execute function public.guard_booking_document();

-- Both portal claim endpoints update by verified email. Skip only provisional rows.
-- Keep the guard on this row so existing session admins need no approval-table grants.
alter table public.client_sessions add column booking_review_pending boolean not null default false;
create function public.guard_booking_session() returns trigger language plpgsql set search_path=public as $$
begin
  if nullif(current_setting('booking.writer',true),'') is not null then return new; end if;
  if new.booking_review_pending<>old.booking_review_pending then raise exception 'booking_managed'; end if;
  if old.client_user_id is null and new.client_user_id is not null then return null; end if;
  if (old.session_date,old.location,old.client_name,old.client_email,old.session_type,old.current_status)
    is distinct from (new.session_date,new.location,new.client_name,new.client_email,new.session_type,new.current_status)
    then raise exception 'booking_managed'; end if;
  return new;
end $$;
create trigger booking_session_guard before update on public.client_sessions for each row
  when (old.booking_review_pending or new.booking_review_pending) execute function public.guard_booking_session();

create function public.guard_booking_mail() returns trigger language plpgsql set search_path=public as $$
declare a booking_approvals;
begin
  if tg_table_name='invoice_emails' then select * into a from booking_approvals where invoice_id=new.invoice_id;
  else select * into a from booking_approvals where contract_id=new.contract_id; end if;
  if found and new.status='sending' and (a.state<>'accepted' or new.idempotency_key like 'followup-%') and current_setting('booking.writer',true) is distinct from a.id::text
    and new.kind in ('invoice','contract','reminder') then raise exception 'booking_managed'; end if;
  return new;
end $$;
create trigger booking_invoice_mail before insert or update of status on public.invoice_emails for each row execute function public.guard_booking_mail();
create trigger booking_contract_mail before insert or update of status on public.contract_emails for each row execute function public.guard_booking_mail();

create function public.booking_fingerprint(i uuid,c uuid) returns text language sql stable set search_path=public as $$
  select encode(sha256(convert_to(jsonb_build_array(invoice_document(i),to_jsonb(t))::text,'UTF8')),'hex')
  from contracts t where t.id=c;
$$;

create function public.save_booking_review(p_inquiry bigint,p_revision int,p_payload jsonb)
returns public.booking_approvals language plpgsql set search_path=public as $$
declare
  a booking_approvals; b booking_preparations; r jsonb:=p_payload->'review'; links jsonb;
  f jsonb:=r#>'{invoice,fields}'; recipient_email text:=f->>'client_email';
  i invoices; c contracts; s timestamptz:=(p_payload->>'start')::timestamptz;
  e timestamptz:=(p_payload->>'end')::timestamptz;
begin
  perform 1 from inquiries where id=p_inquiry and lower(trim(email))=recipient_email for update;
  if not found or (f->>'inquiry_id')::bigint is distinct from p_inquiry or r#>>'{contract,client_email}' is distinct from recipient_email
    or (r#>>'{contract,inquiry_id}')::bigint is distinct from p_inquiry or f->>'client_session_id' is not null
    then raise exception 'booking_identity'; end if;
  perform set_config('booking.actor',case when p_payload->>'actor'='sync' then 'sync' else 'admin' end,true);
  select * into a from booking_approvals where inquiry_id=p_inquiry for update;
  if coalesce(a.revision,0) is distinct from p_revision or a.intent is not null then raise exception 'booking_stale'; end if;
  if a.id is null then
    insert into booking_approvals(inquiry_id,recipient) values(p_inquiry,recipient_email) returning * into a;
  end if;
  if a.recipient<>recipient_email and a.preparation_id is not null then raise exception 'booking_identity'; end if;
  perform pg_advisory_xact_lock(911206);
  if exists(select 1 from booking_approvals where id<>a.id and start_at<e and end_at>s and state<>'review') then raise exception 'booking_overlap'; end if;
  perform set_config('booking.writer',a.id::text,true);
  if a.preparation_id is null then
    links:=prepare_booking_bundle(a.id,r,(p_payload->'gallery')||'{"privacy":"client_only"}'::jsonb);
    select * into strict b from booking_preparations where id=(links->>'id')::uuid;
    update client_sessions set booking_review_pending=true
      where id=(select client_session_id from invoices where id=b.invoice_id) and client_user_id is null;
    if not found then raise exception 'booking_identity'; end if;
  else
    select * into strict b from booking_preparations where id=a.preparation_id for update;
    select * into strict i from invoices where id=b.invoice_id and status='draft' and not is_practice and deleted_at is null for update;
    select * into strict c from contracts where id=b.contract_id and status='draft' and not is_practice and deleted_at is null for update;
    perform save_invoice(i.id,i.revision,f||jsonb_build_object('client_session_id',i.client_session_id),
      r#>'{invoice,items}',r#>'{invoice,schedule}','booking_review');
    perform save_contract(c.id,c.revision,(r->'contract')||jsonb_build_object('invoice_id',i.id),'booking_review');
    update booking_preparations set review_snapshot=r,client_name=f->>'client_name' where id=b.id;
    update client_sessions set client_name=f->>'client_name',session_type=f->>'service_label',session_date=s,location=f->>'location'
      where id=i.client_session_id and lower(client_email)=recipient_email and current_status='booking_in_progress' and booking_review_pending;
    if not found then raise exception 'booking_identity'; end if;
    update client_galleries set client_name=f->>'client_name',session_date=(f->>'session_date')::date,location=f->>'location',
      title=left((f->>'client_name')||' · '||(f->>'service_label'),160)
      where id=b.gallery_id and status='draft' and privacy='client_only' and lower(client_email)=recipient_email
        and client_session_id=i.client_session_id and invoice_id=i.id and contract_id=c.id;
    if not found then raise exception 'booking_gallery'; end if;
  end if;
  select * into strict i from invoices where id=b.invoice_id;
  if i.total_cents is distinct from (p_payload->>'total')::int then raise exception 'booking_total'; end if;
  update booking_approvals set revision=p_revision+1,preparation_id=b.id,invoice_id=b.invoice_id,contract_id=b.contract_id,
    gallery_id=b.gallery_id,facts=p_payload->'facts',state='ready',recipient=recipient_email,problem='',updated_at=now(),
    rate_snapshot=jsonb_build_object('card',p_payload->'card','duration',p_payload->'duration','zone',p_payload->'zone',
      'currency','USD','tax',p_payload->'tax','items',r#>'{invoice,items}','schedule',r#>'{invoice,schedule}',
      'template',r#>'{contract,template_id}','template_version',r#>'{contract,template_version}'),
    start_at=s,end_at=e,issue_date=i.issue_date,total=i.total_cents,deposit=(r#>>'{invoice,schedule,0,amount_cents}')::int,digest=p_payload->>'digest',
    document_hash=booking_fingerprint(b.invoice_id,b.contract_id) where id=a.id returning * into a;
  return a;
end $$;

-- One approved intent, one MIME message, two native records. A timeout never becomes a retryable failure.
create function public.claim_booking_delivery(p_id uuid,p_revision int,p_digest text,p_text text,p_subject text,p_retry boolean,p_seconds int)
returns public.booking_approvals language plpgsql set search_path=public as $$
declare a booking_approvals; i invoices; c contracts; k text;
begin
  perform 1 from inquiries where id=(select inquiry_id from booking_approvals where id=p_id) for update;
  select * into strict a from booking_approvals where id=p_id for update;
  if a.revision<>p_revision or a.digest is distinct from p_digest or a.problem<>'' or
     (case when p_retry then a.state<>'failed' or a.intent is null else a.state<>'ready' or a.intent is not null end)
    then raise exception 'booking_stale'; end if;
  perform 1 from inquiries where id=a.inquiry_id and lower(trim(email))=a.recipient for update;
  if not found then raise exception 'booking_identity'; end if;
  select * into strict i from invoices where id=a.invoice_id and not is_practice and deleted_at is null for update;
  select * into strict c from contracts where id=a.contract_id and not is_practice and deleted_at is null for update;
  if i.client_email<>a.recipient or c.client_email<>a.recipient or c.invoice_id is distinct from i.id
    or i.inquiry_id is distinct from a.inquiry_id or c.inquiry_id is distinct from a.inquiry_id or i.total_cents<>a.total
    or a.start_at<=now() or c.superseded_by_id is not null or c.client_signed_at is not null or c.declined_at is not null
    or invoice_paid_cents(i.id)>0 then raise exception 'booking_identity'; end if;
  perform 1 from client_galleries where id=a.gallery_id and privacy='client_only' and status='draft' and expires_at is null
    and invoice_id=i.id and contract_id=c.id and client_email=a.recipient and client_session_id=i.client_session_id for update;
  if not found then raise exception 'booking_gallery'; end if;
  perform 1 from client_sessions where id=i.client_session_id and client_email=a.recipient and session_date=a.start_at
    and location=i.location and current_status='booking_in_progress' for update;
  if not found then raise exception 'booking_identity'; end if;
  perform set_config('booking.actor','admin',true);
  perform set_config('booking.writer',a.id::text,true);
  if not p_retry then
    if i.status<>'draft' or c.status<>'draft' or a.document_hash is distinct from booking_fingerprint(i.id,c.id)
      then raise exception 'booking_stale'; end if;
    perform issue_invoice(i.id,365,'booking_approval');
    perform issue_contract(c.id,c.revision,p_text,365,'booking_approval');
    update client_sessions set booking_review_pending=false where id=i.client_session_id and booking_review_pending;
    if not found then raise exception 'booking_identity'; end if;
    update inquiries set session_date=i.session_date,preferred_time=i.session_time,location=i.location where id=a.inquiry_id;
    a.intent:=gen_random_uuid();
    a.approved_snapshot:=jsonb_build_object('invoice',invoice_document(i.id),'contract',p_text,'subject',p_subject,
      'revision',a.revision,'digest',a.digest,'rate_snapshot',a.rate_snapshot,'seconds',p_seconds,'invoice_version',i.link_version,'contract_version',c.link_version);
  elsif i.status<>'sent' or c.status<>'sent' or c.document_text is distinct from p_text or a.attempts>=3
    or a.approved_snapshot->>'subject' is distinct from p_subject or (a.approved_snapshot->>'invoice_version')::int<>i.link_version
    or (a.approved_snapshot->>'contract_version')::int<>c.link_version or i.link_expires_at<=now() or c.link_expires_at<=now()
    then raise exception 'booking_stale';
  end if;
  k:='booking-'||a.intent::text;
  insert into invoice_emails(invoice_id,kind,idempotency_key,to_email,subject)
    values(i.id,'invoice',k,a.recipient,p_subject) on conflict(idempotency_key) do update set status='sending',error=null
    where invoice_emails.status='failed' and p_retry;
  if not found then raise exception 'booking_stale'; end if;
  insert into contract_emails(contract_id,kind,idempotency_key,to_email,subject)
    values(c.id,'contract',k,a.recipient,p_subject) on conflict(idempotency_key) do update set status='sending',error=null
    where contract_emails.status='failed' and p_retry;
  if not found then raise exception 'booking_stale'; end if;
  update booking_approvals set state='sending',intent=a.intent,approved_at=coalesce(approved_at,now()),updated_at=now(),
    approved_snapshot=a.approved_snapshot,attempts=attempts+1,revision=revision+1 where id=p_id returning * into a;
  return a;
end $$;

create function public.finish_booking_delivery(p_intent uuid,p_attempt integer,p_result text,p_provider text)
returns void language plpgsql set search_path=public as $$
declare a booking_approvals; k text:='booking-'||p_intent::text; outcome text; stamp timestamptz;
begin
  select * into strict a from booking_approvals where intent=p_intent for update;
  if a.attempts<>p_attempt or not (a.state='sending' or (a.state='unknown' and p_result='accepted'))
    or p_result not in ('accepted','unknown','failed') or (p_result='accepted' and coalesce(p_provider,'')='')
    then raise exception 'booking_stale'; end if;
  perform set_config('booking.actor','delivery',true);
  -- An uncertain transport keeps both native email log entries in "sending".
  -- Only the locked intent may write this status outside the initial claim.
  perform set_config('booking.writer',a.id::text,true);
  outcome:=case p_result when 'accepted' then 'sent' when 'failed' then 'failed' else 'sending' end;
  stamp:=case when outcome='sent' then now() end;
  update invoice_emails set status=outcome,sent_at=stamp,gmail_message_id=p_provider,error=case when stamp is null then p_result end
    where idempotency_key=k and invoice_id=a.invoice_id;
  update contract_emails set status=outcome,sent_at=stamp,gmail_message_id=p_provider,error=case when stamp is null then p_result end
    where idempotency_key=k and contract_id=a.contract_id;
  update booking_approvals set state=p_result,gmail_id=p_provider,updated_at=now(),revision=revision+1 where id=a.id;
end $$;
do $$
declare fn regprocedure;
begin
  for fn in select oid::regprocedure from pg_proc where pronamespace='public'::regnamespace and proname in
    ('audit_booking_approval','guard_booking_document','guard_booking_mail','guard_booking_session','booking_fingerprint','save_booking_review','claim_booking_delivery','finish_booking_delivery')
  loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to service_role',fn);
  end loop;
end $$;
commit;
