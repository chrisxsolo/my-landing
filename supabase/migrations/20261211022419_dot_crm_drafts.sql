-- Separate draft-only entry point. The public API still authenticates with a scoped credential.
begin;
create table public.dot_crm_draft_requests (
  request_id uuid primary key,
  request_hash text not null check (request_hash ~ '^[a-f0-9]{64}$'),
  inquiry_id bigint references public.inquiries(id) on delete set null,
  invoice_id uuid references public.invoices(id) on delete set null,
  contract_id uuid references public.contracts(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.dot_crm_draft_requests enable row level security;
revoke all on public.dot_crm_draft_requests from public, anon, authenticated;
grant select, insert on public.dot_crm_draft_requests to service_role;
create index dot_crm_draft_requests_inquiry on public.dot_crm_draft_requests(inquiry_id);

create function public.prepare_dot_booking_drafts(p_request_id uuid, p_request_hash text, p_invoice jsonb, p_contract jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  existing public.dot_crm_draft_requests%rowtype;
  fields jsonb := p_invoice->'fields';
  inquiry bigint := (fields->>'inquiry_id')::bigint;
  booking public.inquiries%rowtype;
  template public.contract_templates%rowtype;
  invoice jsonb; contract jsonb; schedule_total bigint;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));
  select * into existing from public.dot_crm_draft_requests where request_id=p_request_id;
  if found then
    if existing.request_hash is distinct from p_request_hash or existing.inquiry_id is distinct from inquiry then raise exception 'crm_request_conflict'; end if;
    if existing.invoice_id is null or existing.contract_id is null then raise exception 'crm_records_removed'; end if;
    return jsonb_build_object('invoice_id',existing.invoice_id,'contract_id',existing.contract_id,'reused',true);
  end if;
  select * into booking from public.inquiries where id=inquiry for update;
  if not found or lower(btrim(booking.email)) is distinct from fields->>'client_email'
    or fields->>'client_email' is distinct from p_contract->>'client_email'
    or btrim(booking.name) is distinct from fields->>'client_name'
    or fields->>'client_name' is distinct from p_contract->>'client_name'
    or inquiry is distinct from (p_contract->>'inquiry_id')::bigint
  then raise exception 'crm_booking_mismatch'; end if;
  if exists(select 1 from public.invoices where inquiry_id=inquiry and status <> 'void')
    or exists(select 1 from public.contracts where inquiry_id=inquiry and status <> 'void' and superseded_by_id is null)
  then raise exception 'crm_existing_documents'; end if;
  select * into template from public.contract_templates where id=(p_contract->>'template_id')::uuid for share;
  if not found or template.archived_at is not null or template.version is distinct from (p_contract->>'template_version')::integer
    or template.body is distinct from p_contract->>'body' or template.countersign_required is distinct from (p_contract->>'countersign_required')::boolean
  then raise exception 'crm_template_changed'; end if;
  -- No client session or gallery is created, published or reassigned by this operation.
  if nullif(fields->>'client_session_id','') is not null then raise exception 'crm_booking_mismatch'; end if;
  invoice := public.save_invoice(null, 0, fields, p_invoice->'items', p_invoice->'schedule', 'dot_crm');
  select sum((value->>'amount_cents')::bigint) into schedule_total from jsonb_array_elements(p_invoice->'schedule');
  if schedule_total is distinct from (invoice->>'total_cents')::bigint or schedule_total <= 0 then raise exception 'crm_schedule_mismatch'; end if;
  contract := public.save_contract(null, 0, p_contract || jsonb_build_object('invoice_id',invoice->>'id','supersedes_id',null), 'dot_crm');
  insert into public.dot_crm_draft_requests(request_id,request_hash,inquiry_id,invoice_id,contract_id)
    values(p_request_id,p_request_hash,inquiry,(invoice->>'id')::uuid,(contract->>'id')::uuid);
  return jsonb_build_object('invoice_id',invoice->>'id','contract_id',contract->>'id','reused',false);
end $$;
revoke all on function public.prepare_dot_booking_drafts(uuid,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.prepare_dot_booking_drafts(uuid,text,jsonb,jsonb) to service_role;
commit;
