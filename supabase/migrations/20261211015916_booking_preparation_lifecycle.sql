-- Keep preparation history when existing draft deletion and gallery purge remove linked records.
begin;
alter table public.booking_preparations alter column inquiry_id drop not null;
alter table public.booking_preparations drop constraint booking_preparations_inquiry_id_fkey;
alter table public.booking_preparations add constraint booking_preparations_inquiry_id_fkey foreign key (inquiry_id) references public.inquiries(id) on delete set null;
alter table public.booking_preparations alter column invoice_id drop not null;
alter table public.booking_preparations drop constraint booking_preparations_invoice_id_fkey;
alter table public.booking_preparations add constraint booking_preparations_invoice_id_fkey foreign key (invoice_id) references public.invoices(id) on delete set null;
alter table public.booking_preparations alter column contract_id drop not null;
alter table public.booking_preparations drop constraint booking_preparations_contract_id_fkey;
alter table public.booking_preparations add constraint booking_preparations_contract_id_fkey foreign key (contract_id) references public.contracts(id) on delete set null;
alter table public.booking_preparations alter column gallery_id drop not null;
alter table public.booking_preparations drop constraint booking_preparations_gallery_id_fkey;
alter table public.booking_preparations add constraint booking_preparations_gallery_id_fkey foreign key (gallery_id) references public.client_galleries(id) on delete set null;

create or replace function public.prepare_booking_bundle(p_request_id uuid, p_review jsonb, p_gallery jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  existing public.booking_preparations%rowtype;
  v_inquiry_id bigint := (p_review->'invoice'->'fields'->>'inquiry_id')::bigint;
  invoice jsonb; contract jsonb; v_gallery_id uuid; preparation_id uuid; v_session_id uuid; v_inquiry_email text;
  fields jsonb := p_review->'invoice'->'fields';
  bundle jsonb := p_review->'bundle';
begin
  -- Serialize all preparations for a booking, including distinct browser tabs.
  select email into v_inquiry_email from public.inquiries where id = v_inquiry_id for update;
  if not found then raise exception 'bundle_booking_missing'; end if;
  select * into existing from public.booking_preparations where request_id = p_request_id;
  if found then
    if existing.inquiry_id is distinct from v_inquiry_id then raise exception 'bundle_conflict'; end if;
    if existing.invoice_id is null or existing.contract_id is null or existing.gallery_id is null then raise exception 'bundle_records_removed'; end if;
    return jsonb_build_object('id',existing.id,'invoice_id',existing.invoice_id,'contract_id',existing.contract_id,'gallery_id',existing.gallery_id,'reused',true);
  end if;
  if exists(select 1 from public.booking_preparations b where b.inquiry_id = v_inquiry_id)
    or exists(select 1 from public.invoices i where i.inquiry_id = v_inquiry_id and i.status <> 'void')
    or exists(select 1 from public.contracts c where c.inquiry_id = v_inquiry_id and c.status <> 'void' and c.superseded_by_id is null)
  then raise exception 'bundle_existing_documents'; end if;
  if (p_review->'contract'->>'inquiry_id')::bigint is distinct from v_inquiry_id then raise exception 'bundle_conflict'; end if;
  if lower(btrim(v_inquiry_email)) is distinct from lower(btrim(fields->>'client_email'))
    or lower(btrim(p_review->'contract'->>'client_email')) is distinct from lower(btrim(fields->>'client_email'))
  then raise exception 'bundle_conflict'; end if;
  v_session_id := nullif(fields->>'client_session_id','')::uuid;
  if v_session_id is not null then
    -- Reuse only the session explicitly selected by the photographer.
    perform 1 from public.client_sessions where id=v_session_id and lower(client_email)=lower(fields->>'client_email') for update;
    if not found then raise exception 'bundle_session_mismatch'; end if;
  else
    insert into public.client_sessions(client_name,client_email,session_type,session_date,location,current_status)
    values(fields->>'client_name',fields->>'client_email',fields->>'service_label',
      case when nullif(fields->>'session_date','') is not null and coalesce(fields->>'session_time','') ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        then ((fields->>'session_date') || ' ' || (fields->>'session_time'))::timestamp at time zone 'America/Los_Angeles' else null end,
      fields->>'location','booking_in_progress') returning id into v_session_id;
  end if;
  fields := fields || jsonb_build_object('client_session_id',v_session_id);
  invoice := public.save_invoice(null, 0, fields, p_review->'invoice'->'items', p_review->'invoice'->'schedule', 'booking_bundle');
  contract := public.save_contract(null, 0, (p_review->'contract') || jsonb_build_object('invoice_id',invoice->>'id'), 'booking_bundle');
  insert into public.client_galleries (
    slug,title,status,privacy,client_name,client_email,client_session_id,inquiry_id,invoice_id,contract_id,session_date,location,
    design,proofing,downloads_enabled,individual_downloads,gallery_downloads,original_downloads,web_downloads,require_download_email,expires_at
  ) values (
    'booking-' || replace(gen_random_uuid()::text,'-',''), left((fields->>'client_name') || ' · ' || (fields->>'service_label'),160),
    'draft', p_gallery->>'privacy',fields->>'client_name',fields->>'client_email',v_session_id,v_inquiry_id,(invoice->>'id')::uuid,(contract->>'id')::uuid,
    nullif(fields->>'session_date','')::date,coalesce(fields->>'location',''),p_gallery->'design',p_gallery->'proofing',
    (p_gallery->>'downloads_enabled')::boolean,(p_gallery->>'individual_downloads')::boolean,(p_gallery->>'gallery_downloads')::boolean,
    (p_gallery->>'original_downloads')::boolean,(p_gallery->>'web_downloads')::boolean,(p_gallery->>'require_download_email')::boolean,
    null
  ) returning id into v_gallery_id;
  insert into public.gallery_activity(gallery_id,event,details) values(v_gallery_id,'created','{"source":"booking_bundle"}');
  insert into public.booking_preparations(request_id,inquiry_id,invoice_id,contract_id,gallery_id,client_name,client_email,review_snapshot,prep_subject,prep_message,questions)
  values(p_request_id,v_inquiry_id,(invoice->>'id')::uuid,(contract->>'id')::uuid,v_gallery_id,fields->>'client_name',fields->>'client_email',p_review,bundle->>'prep_subject',bundle->>'prep_message',bundle->'questions')
  returning id into preparation_id;
  return jsonb_build_object('id',preparation_id,'invoice_id',invoice->>'id','contract_id',contract->>'id','gallery_id',v_gallery_id,'reused',false);
end $$;

commit;
