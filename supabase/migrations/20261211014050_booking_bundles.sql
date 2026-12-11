-- CLI migration creation unavailable in this workspace (binary exits SIGKILL).
-- Service-only presets and atomic, draft-only booking preparation.
begin;
create table public.booking_bundles (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100),
  package_key text not null,
  template_id uuid not null references public.contract_templates(id),
  retainer_percent integer not null check (retainer_percent between 1 and 100),
  retainer_due_days integer not null check (retainer_due_days between 0 and 60),
  balance_days_before integer not null check (balance_days_before between 0 and 365),
  prep_subject text not null check (length(prep_subject) between 1 and 200),
  prep_message text not null check (length(prep_message) between 1 and 12000),
  questions jsonb not null default '[]' check (jsonb_typeof(questions) = 'array' and jsonb_array_length(questions) <= 30),
  gallery_settings jsonb not null check (jsonb_typeof(gallery_settings) = 'object'),
  revision integer not null default 1,
  created_at timestamptz not null default now()
);
create index booking_bundles_template_idx on public.booking_bundles(template_id);
create table public.booking_preparations (
  id uuid primary key default gen_random_uuid(), request_id uuid not null unique,
  inquiry_id bigint not null unique references public.inquiries(id),
  invoice_id uuid not null unique references public.invoices(id),
  contract_id uuid not null references public.contracts(id),
  gallery_id uuid not null references public.client_galleries(id),
  client_name text not null, client_email text not null,
  review_snapshot jsonb not null,
  prep_subject text not null, prep_message text not null,
  questions jsonb not null check (jsonb_typeof(questions) = 'array'),
  answers jsonb not null default '{}' check (jsonb_typeof(answers) = 'object'),
  submitted_at timestamptz, revision integer not null default 1,
  created_at timestamptz not null default now()
);
create index booking_preparations_contract_idx on public.booking_preparations(contract_id);
create index booking_preparations_gallery_idx on public.booking_preparations(gallery_id);
alter table public.booking_bundles enable row level security;
alter table public.booking_preparations enable row level security;
revoke all on public.booking_bundles, public.booking_preparations from public, anon, authenticated;
grant all on public.booking_bundles, public.booking_preparations to service_role;

create function public.prepare_booking_bundle(p_request_id uuid, p_review jsonb, p_gallery jsonb)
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
    if existing.inquiry_id <> v_inquiry_id then raise exception 'bundle_conflict'; end if;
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

create function public.submit_booking_questionnaire(p_invoice_id uuid, p_link_version integer, p_revision integer, p_answers jsonb)
returns void language plpgsql security invoker set search_path = public as $$
declare
  invoice public.invoices%rowtype;
  preparation public.booking_preparations%rowtype;
begin
  select * into invoice from public.invoices where id = p_invoice_id for update;
  if not found or invoice.status <> 'sent' or invoice.is_practice or invoice.link_version <> p_link_version
    or (invoice.link_expires_at is not null and invoice.link_expires_at <= clock_timestamp())
  then raise exception 'questionnaire_link_invalid'; end if;
  select * into preparation from public.booking_preparations where invoice_id = p_invoice_id for update;
  if not found then raise exception 'questionnaire_missing'; end if;
  if lower(btrim(preparation.client_email)) <> lower(btrim(invoice.client_email)) then raise exception 'questionnaire_link_invalid'; end if;
  -- A retry after a lost successful response returns the same saved answers.
  if preparation.submitted_at is not null and preparation.answers = p_answers then return; end if;
  if preparation.revision <> p_revision then raise exception 'bundle_conflict'; end if;
  if jsonb_typeof(p_answers) <> 'object' or length(p_answers::text) > 70000 then raise exception 'questionnaire_invalid'; end if;
  if exists(select 1 from jsonb_each(p_answers) a where jsonb_typeof(a.value) <> 'string' or length(a.value #>> '{}') > 2000
    or not exists(select 1 from jsonb_array_elements(preparation.questions) q where q->>'id' = a.key))
    or exists(select 1 from jsonb_array_elements(preparation.questions) q where (q->>'required')::boolean and btrim(coalesce(p_answers->>(q->>'id'),'')) = '')
  then raise exception 'questionnaire_invalid'; end if;
  update public.booking_preparations set answers=p_answers,submitted_at=clock_timestamp(),revision=revision+1 where id=preparation.id;
end $$;
revoke all on function public.prepare_booking_bundle(uuid,jsonb,jsonb), public.submit_booking_questionnaire(uuid,integer,integer,jsonb) from public,anon,authenticated;
grant execute on function public.prepare_booking_bundle(uuid,jsonb,jsonb), public.submit_booking_questionnaire(uuid,integer,integer,jsonb) to service_role;

-- A future booking's empty draft must not expire before its photographs arrive.
-- Only galleries created by this bundle workflow inherit a publication-relative expiry.
create function public.booking_gallery_expiration()
returns trigger language plpgsql security invoker set search_path = public as $$
declare policy text;
begin
  if new.status = 'published' and old.status <> 'published' and new.expires_at is null then
    select review_snapshot->'bundle'->'gallery_settings'->>'expiration_policy' into policy
      from public.booking_preparations where gallery_id=new.id;
    new.expires_at := case policy
      when '30d' then now()+interval '30 days' when '90d' then now()+interval '90 days'
      when '6mo' then now()+interval '6 months' when '1y' then now()+interval '1 year'
      else null end;
  end if;
  return new;
end $$;
revoke all on function public.booking_gallery_expiration() from public,anon,authenticated;
grant execute on function public.booking_gallery_expiration() to service_role;
create trigger booking_gallery_expiration before update of status on public.client_galleries
  for each row execute function public.booking_gallery_expiration();
commit;
