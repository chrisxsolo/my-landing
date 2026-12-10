-- Private-link signing, authorized by the studio owner. The public API must
-- resolve the HMAC link first; only service_role can call this transaction.
-- Existing signatures and completed documents are never rewritten.
create table if not exists public.contract_signature_notifications (
  contract_id uuid primary key references public.contracts(id) on delete restrict,
  next_attempt_at timestamptz not null default now(),
  delivered_at timestamptz,
  last_error text
);
alter table public.contract_signature_notifications enable row level security;
alter table public.contract_signature_notifications force row level security;
revoke all on public.contract_signature_notifications from public, anon, authenticated;
grant select, insert, update on public.contract_signature_notifications to service_role;

create or replace function public.sign_contract_by_link(p_contract_id uuid, p_link_version integer, p_signature jsonb)
returns jsonb language plpgsql set search_path = public, extensions as $$
declare
  v public.contracts%rowtype;
  s public.contract_settings%rowtype;
  signature_time timestamptz := now();
  automatic_intent text := 'Apply my typed photographer signature automatically when the client signs, as authorized by the studio owner.';
begin
  select * into v from public.contracts where id = p_contract_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.status <> 'sent' or v.superseded_by_id is not null then raise exception 'contract_not_open'; end if;
  if v.link_version is distinct from p_link_version or v.link_expires_at is null or v.link_expires_at <= now() then
    raise exception 'contract_link_changed';
  end if;
  if v.sign_by is not null and v.sign_by < (now() at time zone 'America/Los_Angeles')::date then raise exception 'contract_expired'; end if;
  if v.client_signed_at is not null or v.completed_at is not null then raise exception 'contract_already_signed'; end if;
  if v.document_sha256 is distinct from p_signature->>'document_sha256'
     or v.document_sha256 is distinct from encode(digest(v.document_text, 'sha256'), 'hex') then
    raise exception 'contract_document_changed';
  end if;
  if v.countersign_required then
    select * into s from public.contract_settings where id = 1 for share;
    if length(btrim(coalesce(s.photographer_name, ''))) < 2 then raise exception 'contract_missing_photographer_name'; end if;
    if btrim(coalesce(s.photographer_email, '')) = '' then raise exception 'contract_missing_photographer_email'; end if;
  end if;
  insert into public.contract_signatures
    (contract_id, role, signer_name, signer_email, method, signature_text, signature_png, document_sha256,
     consent_version, consent_text, intent_text, ip_address, user_agent, signed_at)
  values (v.id, 'client', p_signature->>'signer_name', v.client_email, p_signature->>'method', coalesce(p_signature->>'signature_text',''),
    p_signature->>'signature_png', v.document_sha256, p_signature->>'consent_version', p_signature->>'consent_text',
    p_signature->>'intent_text', left(coalesce(p_signature->>'ip_address',''),80), left(coalesce(p_signature->>'user_agent',''),400), signature_time);
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'signed', 'client', jsonb_build_object('role','client','signer_name',p_signature->>'signer_name',
    'email',v.client_email,'method',p_signature->>'method','document_sha256',v.document_sha256,'authentication','private_link',
    'email_verified',false,'ip_address',left(coalesce(p_signature->>'ip_address',''),80),'user_agent',left(coalesce(p_signature->>'user_agent',''),400)));
  if v.countersign_required then
    insert into public.contract_signatures
      (contract_id, role, signer_name, signer_email, method, signature_text, document_sha256, consent_version, consent_text, intent_text, signed_at)
    values (v.id,'photographer',s.photographer_name,s.photographer_email,'typed',s.photographer_name,v.document_sha256,
      '2026-12-10-studio-auto',automatic_intent,automatic_intent,signature_time);
    insert into public.contract_events (contract_id,kind,actor,detail)
    values (v.id,'signed','system',jsonb_build_object('role','photographer','signer_name',s.photographer_name,
      'email',s.photographer_email,'method','typed','document_sha256',v.document_sha256,'automatic',true,'authorization','studio_owner'));
  end if;
  update public.contracts set client_signed_at = signature_time,
    photographer_signed_at = case when v.countersign_required then signature_time else null end,
    completed_at = signature_time where id = v.id;
  insert into public.contract_events(contract_id,kind,actor) values(v.id,'completed','system');
  insert into public.contract_signature_notifications(contract_id) values(v.id);
  return jsonb_build_object('id',v.id,'completed',true);
end $$;
revoke all on function public.sign_contract_by_link(uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.sign_contract_by_link(uuid, integer, jsonb) to service_role;

-- Reuse the existing studio worker host and secret, without exposing either.
create or replace function public.tick_contract_signature_notifications()
returns bigint language plpgsql security definer set search_path = public, pg_temp as $$
declare v_url text; v_secret text; v_request bigint;
begin
  if not exists (select 1 from public.contract_signature_notifications where delivered_at is null and next_attempt_at <= now()) then return null; end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'publication_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'publication_worker_cron_secret';
  if v_url is null or v_secret is null then return null; end if;
  v_url := replace(v_url, '/api/content-publishing/worker', '/api/contract-notifications/worker');
  if v_url !~ '^https://(www\.)?soloxsnaps\.com/api/contract-notifications/worker$' then return null; end if;
  select net.http_get(url := v_url, headers := jsonb_build_object('authorization','Bearer ' || v_secret), timeout_milliseconds := 55000) into v_request;
  return v_request;
end $$;
revoke all on function public.tick_contract_signature_notifications() from public, anon, authenticated;
select cron.schedule('contract-signature-notification-tick', '*/5 * * * *', $$select public.tick_contract_signature_notifications()$$);
