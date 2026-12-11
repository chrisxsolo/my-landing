-- Client-requested renewal: only the current expired link may initiate renewal.
create table if not exists public.client_document_recoveries (
  id uuid primary key default gen_random_uuid(),
  scope text not null check (scope in ('invoice', 'contract')),
  document_id uuid not null,
  requested_at timestamptz not null default now(),
  status text not null default 'sending' check (status in ('sending', 'sent', 'uncertain')),
  gmail_message_id text
);
alter table public.client_document_recoveries enable row level security;
revoke all on public.client_document_recoveries from anon, authenticated;
grant all on public.client_document_recoveries to service_role;
create index if not exists client_document_recovery_lookup on public.client_document_recoveries(scope, document_id, requested_at desc);

create or replace function public.renew_expired_client_document(p_scope text, p_id uuid, p_version integer)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare v_version integer; v_expiry timestamptz; v_status text; v_practice boolean; v_id uuid; v_email text;
begin
  if p_scope = 'invoice' then
    select link_version, link_expires_at, status, is_practice, client_email
      into v_version, v_expiry, v_status, v_practice, v_email from public.invoices where id = p_id for update;
  elsif p_scope = 'contract' then
    select link_version, link_expires_at, status, is_practice, client_email
      into v_version, v_expiry, v_status, v_practice, v_email from public.contracts where id = p_id for update;
  else return null;
  end if;
  if v_version is null or v_version <> p_version or v_status <> 'sent' or v_practice
    or v_expiry is null or v_expiry > now() then return null; end if;
  if exists (select 1 from public.client_document_recoveries where scope = p_scope and document_id = p_id and requested_at > now() - interval '1 day') then return null; end if;
  insert into public.client_document_recoveries(scope, document_id) values(p_scope, p_id) returning id into v_id;
  if p_scope = 'invoice' then
    update public.invoices set link_version = link_version + 1, link_expires_at = now() + interval '30 days' where id = p_id;
  else
    -- Access expiry only: never alter the agreement, signature evidence or signing deadline.
    update public.contracts set link_version = link_version + 1, link_expires_at = now() + interval '30 days' where id = p_id;
  end if;
  return jsonb_build_object('id', v_id, 'version', v_version + 1, 'email', v_email);
end $$;
revoke all on function public.renew_expired_client_document(text, uuid, integer) from public, anon, authenticated;
grant execute on function public.renew_expired_client_document(text, uuid, integer) to service_role;

-- Recipient reassignment must revoke both invoice and guided-booking bearer links.
create or replace function public.invoice_recipient_link_guard()
returns trigger language plpgsql security invoker set search_path = public as $$
begin
  if old.status = 'sent' and lower(btrim(new.client_email)) is distinct from lower(btrim(old.client_email)) then
    new.link_version := greatest(old.link_version + 1, new.link_version);
    if new.client_session_id is not null and not exists (
      select 1 from public.client_sessions where id = new.client_session_id
        and lower(btrim(client_email)) = lower(btrim(new.client_email))
    ) then new.client_session_id := null; end if;
  end if;
  return new;
end $$;
revoke all on function public.invoice_recipient_link_guard() from public, anon, authenticated;
grant execute on function public.invoice_recipient_link_guard() to service_role;
create trigger invoice_recipient_link_guard before update of client_email on public.invoices
  for each row execute function public.invoice_recipient_link_guard();
