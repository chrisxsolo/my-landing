begin;
set local lock_timeout = '4s';

-- Check the immutable delivery / signing fact under lock, including recipient
-- and link ownership. A concurrent void or replacement needs a fresh read.
create function public.inbox_document_source(p_id bigint, p_email text, p_ref text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare
  kind text := split_part(p_ref,':',1);
  source_id uuid := split_part(p_ref,':',2)::uuid;
  contract_id uuid;
  parent_id uuid;
begin
  if kind='invoice_email' then
    perform 1 from public.invoice_emails e join public.invoices i on i.id=e.invoice_id
      where e.id=source_id and e.kind='invoice' and e.status='sent' and e.sent_at is not null
        and nullif(e.gmail_message_id,'') is not null and lower(btrim(e.to_email))=p_email
        and i.inquiry_id=p_id and lower(btrim(i.client_email))=p_email
        and i.status='sent' and not i.is_practice and i.deleted_at is null for share nowait;
    return found;
  elsif kind='contract_email' then
    select e.contract_id into contract_id from public.contract_emails e
      where e.id=source_id and e.kind='contract' and e.status='sent' and e.sent_at is not null
        and nullif(e.gmail_message_id,'') is not null and lower(btrim(e.to_email))=p_email for share nowait;
  elsif kind='signed' then
    contract_id := source_id;
  else
    return false;
  end if;
  select c.invoice_id into parent_id from public.contracts c where c.id=contract_id
    and c.status='sent' and c.superseded_by_id is null and c.deleted_at is null and not c.is_practice
    and lower(btrim(c.client_email))=p_email and (c.inquiry_id=p_id or (c.inquiry_id is null and c.invoice_id is not null))
    and (kind<>'signed' or (c.completed_at is not null and c.client_signed_at is not null)) for share nowait;
  if not found then return false; end if;
  if parent_id is null then return true; end if;
  perform 1 from public.invoices i where i.id=parent_id and i.inquiry_id=p_id
    and lower(btrim(i.client_email))=p_email and not i.is_practice and i.deleted_at is null for share nowait;
  return found;
end $$;
revoke all on function public.inbox_document_source(bigint,text,text) from public,anon,authenticated;
grant execute on function public.inbox_document_source(bigint,text,text) to service_role;

-- A stale snapshot, disabled assistant or expired lease must win over a proposed
-- edit. Restrict writes to conversation metadata and missing, supported facts.
create function public.inbox_apply_evidence(
  p_job uuid, p_lease uuid, p_inquiry bigint, p_expected jsonb, p_patch jsonb, p_refs text[]
) returns boolean language plpgsql security invoker set search_path='' as $$
declare
  prior public.inquiries;
  merged public.inquiries;
  job public.inbox_jobs;
  changed text[];
  suppressed integer;
  source_ref text;
begin
  perform public.inbox_assert_live(p_job,p_lease);
  select * into strict job from public.inbox_jobs where id=p_job for update;
  if job.inquiry_id is not null and job.inquiry_id<>p_inquiry then return false; end if;
  select * into prior from public.inquiries where id=p_inquiry for update;
  if not found or prior.status in ('archived','not_interested','manual')
     or (p_expected ?& array['id','email','status','needs_reply_dismissed_at']) is not true
     or exists(select 1 from jsonb_each(p_expected) f
       where (to_jsonb(prior)->f.key) is distinct from f.value) then return false; end if;
  select coalesce(array_agg(key),'{}') into changed from jsonb_object_keys(p_patch) key;
  if not (changed <@ array['status','needs_reply','last_inbound_at','last_outbound_at',
      'last_message_at','last_message_direction','gmail_thread_ids','reply_sent_at',
      'session_date','preferred_time','location','invoice_sent_at','contract_sent_at'])
      or coalesce(cardinality(p_refs),0)=0 then raise exception 'invalid_evidence'; end if;
  foreach source_ref in array p_refs loop
    if source_ref not like 'gmail:%' and
       not public.inbox_document_source(p_inquiry,lower(btrim(prior.email)),source_ref)
      then return false; end if;
  end loop;
  merged := jsonb_populate_record(prior,p_patch);
  if prior.status is distinct from merged.status and (
      prior.status_source='manual' or merged.status is distinct from 'responded'
      or merged.reply_sent_at is null) then return false; end if;
  if cardinality(changed)>0 then
    update public.inquiries set status=merged.status,needs_reply=merged.needs_reply,
      last_inbound_at=merged.last_inbound_at,last_outbound_at=merged.last_outbound_at,
      last_message_at=merged.last_message_at,last_message_direction=merged.last_message_direction,
      gmail_thread_ids=merged.gmail_thread_ids,reply_sent_at=coalesce(prior.reply_sent_at,merged.reply_sent_at),
      invoice_sent_at=coalesce(prior.invoice_sent_at,merged.invoice_sent_at),
      contract_sent_at=coalesce(prior.contract_sent_at,merged.contract_sent_at),
      session_date=coalesce(prior.session_date,merged.session_date),
      preferred_time=coalesce(nullif(prior.preferred_time,''),merged.preferred_time),
      location=coalesce(nullif(prior.location,''),merged.location)
    where id=p_inquiry;
  end if;

  -- Preserve the draft and any claim. The independent worker can restart the
  -- 48-hour timer from a real subsequent answer under its existing rules.
  update public.inquiry_follow_ups set
    status=case when status='drafted' then 'stale' else 'skipped' end,
    stale_at=case when status='drafted' then clock_timestamp() else stale_at end,
    reason='client_replied',detail=null,last_checked_at=clock_timestamp()
  where inquiry_id=p_inquiry and status in ('waiting','needs_review','drafted')
    and lower(btrim(recipient))=lower(btrim(prior.email)) and first_reply_at<merged.last_inbound_at;
  get diagnostics suppressed = row_count;

  update public.inbox_jobs set inquiry_id=p_inquiry,
    evidence=evidence || jsonb_build_object(
      'sources', (select jsonb_agg(distinct value) from jsonb_array_elements(to_jsonb(p_refs) || coalesce(evidence->'sources','[]'::jsonb))),
      'fields', coalesce((select jsonb_agg(distinct value) from jsonb_array_elements(to_jsonb(changed) || coalesce(evidence->'fields','[]'::jsonb))),'[]'::jsonb),
      'followup_stopped', suppressed>0 or coalesce((evidence->>'followup_stopped')::boolean,false))
  where id=p_job;
  return true;
end $$;

revoke all on function public.inbox_apply_evidence(uuid,uuid,bigint,jsonb,jsonb,text[]) from public,anon,authenticated;
grant execute on function public.inbox_apply_evidence(uuid,uuid,bigint,jsonb,jsonb,text[]) to service_role;
-- Replace only legacy stamps copied directly from issuance. This read-only
-- projection leaves explicit manual dates and document records untouched.
create function public.inbox_delivery_dates(ids bigint[])
returns table (id bigint, invoice_sent_at timestamptz, contract_sent_at timestamptz)
language sql stable security invoker set search_path='' as $$
  select q.id,
    case when i.id is null then q.invoice_sent_at else
      (select min(e.sent_at) from public.invoice_emails e where e.invoice_id=i.id
        and e.kind='invoice' and e.status='sent' and nullif(e.gmail_message_id,'') is not null
        and lower(btrim(e.to_email))=lower(btrim(i.client_email))
        and lower(btrim(i.client_email))=lower(btrim(q.email))) end,
    case when c.id is null then q.contract_sent_at else
      (select min(e.sent_at) from public.contract_emails e where e.contract_id=c.id
        and e.kind='contract' and e.status='sent' and nullif(e.gmail_message_id,'') is not null
        and lower(btrim(e.to_email))=lower(btrim(c.client_email))
        and lower(btrim(c.client_email))=lower(btrim(q.email))) end
  from public.inquiries q
  left join public.invoices i on i.inquiry_id=q.id and i.sent_at=q.invoice_sent_at and not i.is_practice
  left join public.contracts c on c.inquiry_id=q.id and c.sent_at=q.contract_sent_at and not c.is_practice
  where q.id=any(ids) and (i.id is not null or c.id is not null)
$$;
revoke all on function public.inbox_delivery_dates(bigint[]) from public,anon,authenticated;
grant execute on function public.inbox_delivery_dates(bigint[]) to service_role;
commit;
