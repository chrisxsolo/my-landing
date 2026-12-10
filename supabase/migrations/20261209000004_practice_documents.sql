-- Practice invoices and contracts: documents the photographer sends to their
-- own inbox to rehearse the real workflow.
--
-- A practice document is marked by one column, is_practice, that only the
-- database sets (create_practice_invoice / create_practice_contract) and that
-- can never change afterwards. Nothing is inferred from a name or an email.
--
-- What the database itself refuses, whatever a route or a screen does:
--   * turning a practice document into a real one, or the reverse
--   * linking a practice document to a booking or a client session
--   * linking a practice contract to a real invoice, or a real one to a practice invoice
--   * putting a practice invoice's money into the payments ledger (so Revenue,
--     the Clients badge and every report never see it)
--   * a client payment report on a practice invoice (so no studio notice is sent)
--   * an email or a sign-in code for a practice document addressed to anyone but
--     the connected Gmail account (the row that claims a send is refused, and
--     every sender writes that row before it calls Gmail)
--
-- Practice documents take their numbers from their own sequences (900001 up),
-- so rehearsing leaves no gap in the real invoice and contract numbers.
--
-- Additive: existing rows keep is_practice = false and behave exactly as before.
-- Undo with 20261209000004_practice_documents_rollback.sql.

create sequence if not exists public.practice_invoice_number_seq start with 900001;
create sequence if not exists public.practice_contract_number_seq start with 900001;

alter table public.invoices add column if not exists is_practice boolean not null default false;
alter table public.contracts add column if not exists is_practice boolean not null default false;

-- A number says which kind of document it is, and the two ranges cannot meet.
alter table public.invoices drop constraint if exists invoices_practice_number_range;
alter table public.invoices add constraint invoices_practice_number_range check (is_practice = (invoice_number >= 900001));
alter table public.contracts drop constraint if exists contracts_practice_number_range;
alter table public.contracts add constraint contracts_practice_number_range check (is_practice = (contract_number >= 900001));

create index if not exists invoices_practice_idx on public.invoices (created_at desc) where is_practice;
create index if not exists contracts_practice_idx on public.contracts (created_at desc) where is_practice;

-- ── guards ──────────────────────────────────────────────────────────────────
create or replace function public.invoices_practice_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.is_practice is distinct from old.is_practice then
    raise exception 'practice_flag_locked';
  end if;
  if new.is_practice and (new.inquiry_id is not null or new.client_session_id is not null) then
    raise exception 'practice_no_booking_link';
  end if;
  return new;
end $$;

create or replace trigger invoices_practice_guard
before insert or update on public.invoices
for each row execute function public.invoices_practice_guard();

create or replace function public.contracts_practice_guard()
returns trigger language plpgsql set search_path = public as $$
declare
  v_other boolean;
begin
  if tg_op = 'UPDATE' and new.is_practice is distinct from old.is_practice then
    raise exception 'practice_flag_locked';
  end if;
  if new.is_practice and new.inquiry_id is not null then
    raise exception 'practice_no_booking_link';
  end if;
  if new.invoice_id is not null then
    select is_practice into v_other from public.invoices where id = new.invoice_id;
    if found and v_other is distinct from new.is_practice then raise exception 'practice_cross_link'; end if;
  end if;
  if new.supersedes_id is not null then
    select is_practice into v_other from public.contracts where id = new.supersedes_id;
    if found and v_other is distinct from new.is_practice then raise exception 'practice_cross_link'; end if;
  end if;
  return new;
end $$;

create or replace trigger contracts_practice_guard
before insert or update on public.contracts
for each row execute function public.contracts_practice_guard();

-- The ledger never holds practice money. Runs after payments_attach_open_invoice
-- (triggers fire in name order), so an automatic attachment is checked too.
create or replace function public.payments_refuse_practice_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.invoice_id is null then return new; end if;
  if exists (select 1 from public.invoices where id = new.invoice_id and is_practice) then
    raise exception 'practice_invoice_no_ledger';
  end if;
  return new;
end $$;

create or replace trigger payments_refuse_practice_invoice
before insert or update of invoice_id on public.payments
for each row execute function public.payments_refuse_practice_invoice();

-- A practice invoice takes no client payment reports, so it never queues a studio notice.
create or replace function public.invoice_payment_reports_refuse_practice()
returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from public.invoices where id = new.invoice_id and is_practice) then
    raise exception 'payment_report_not_payable';
  end if;
  return new;
end $$;

create or replace trigger invoice_payment_reports_refuse_practice
before insert on public.invoice_payment_reports
for each row execute function public.invoice_payment_reports_refuse_practice();

-- A practice document's mail goes to the connected Gmail address and nowhere
-- else. The app checks this before it issues or sends; this is the same rule
-- held where no caller can forget it. Every sender records the send (or the
-- sign-in code) here first, so a refused row is an email that never leaves.
create or replace function public.practice_mail_recipient_guard() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  v_practice boolean;
  v_to text;
  v_inbox text;
begin
  if tg_table_name = 'invoice_emails' then
    select i.is_practice into v_practice from public.invoices i where i.id = new.invoice_id;
    v_to := new.to_email;
  elsif tg_table_name = 'contract_emails' then
    select c.is_practice into v_practice from public.contracts c where c.id = new.contract_id;
    v_to := new.to_email;
  else
    select c.is_practice into v_practice from public.contracts c where c.id = new.contract_id;
    v_to := new.email;
  end if;
  if not coalesce(v_practice, false) then return new; end if;
  select lower(btrim(g.email)) into v_inbox from public.gmail_credentials g where g.id = 1;
  if v_inbox is null or lower(btrim(v_to)) is distinct from v_inbox then
    raise exception 'practice_recipient_mismatch';
  end if;
  return new;
end $$;

drop trigger if exists invoice_emails_practice_recipient on public.invoice_emails;
create trigger invoice_emails_practice_recipient before insert or update of to_email on public.invoice_emails
  for each row execute function public.practice_mail_recipient_guard();
drop trigger if exists contract_emails_practice_recipient on public.contract_emails;
create trigger contract_emails_practice_recipient before insert or update of to_email on public.contract_emails
  for each row execute function public.practice_mail_recipient_guard();
drop trigger if exists contract_verifications_practice_recipient on public.contract_verifications;
create trigger contract_verifications_practice_recipient before insert or update of email on public.contract_verifications
  for each row execute function public.practice_mail_recipient_guard();

-- ── practice payments ───────────────────────────────────────────────────────
-- Simulated money on a practice invoice. It lives here and nowhere else.
create table if not exists public.invoice_practice_payments (
  id              bigint generated always as identity primary key,
  invoice_id      uuid not null references public.invoices(id) on delete cascade,
  amount_cents    integer not null check (amount_cents between 1 and 10000000),
  method          text not null default '' check (char_length(method) <= 60),
  payment_type    text not null default 'other' check (char_length(payment_type) <= 60),
  note            text not null default '' check (char_length(note) <= 2000),
  status          text not null default 'active' check (status in ('active', 'voided')),
  paid_at         timestamptz not null,
  idempotency_key text not null check (char_length(idempotency_key) between 1 and 200),
  created_at      timestamptz not null default now(),
  constraint invoice_practice_payments_key unique (invoice_id, idempotency_key)
);

create index if not exists invoice_practice_payments_invoice_idx on public.invoice_practice_payments (invoice_id, paid_at);

create or replace function public.invoice_practice_payments_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if not exists (select 1 from public.invoices where id = new.invoice_id and is_practice) then
    raise exception 'practice_payment_real_invoice';
  end if;
  return new;
end $$;

create or replace trigger invoice_practice_payments_guard
before insert or update of invoice_id on public.invoice_practice_payments
for each row execute function public.invoice_practice_payments_guard();

-- What has been received on an invoice. A real invoice has only ledger rows
-- and a practice invoice only practice rows, so the sum is the same figure as
-- before for every real invoice.
create or replace function public.invoice_paid_cents(p_invoice_id uuid)
returns bigint language sql stable set search_path = public as $$
  select (coalesce((select sum(amount_cents) from public.payments
                     where invoice_id = p_invoice_id and status = 'active'), 0)
        + coalesce((select sum(amount_cents) from public.invoice_practice_payments
                     where invoice_id = p_invoice_id and status = 'active'), 0))::bigint;
$$;

-- ── functions (each is one transaction) ─────────────────────────────────────
-- A new practice invoice. Its content goes through save_invoice, so it is
-- totalled and checked exactly as a real one is.
create or replace function public.create_practice_invoice(p_fields jsonb, p_items jsonb, p_schedule jsonb, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.invoices (is_practice, invoice_number)
  values (true, nextval('public.practice_invoice_number_seq')) returning id into v_id;
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (v_id, 'created', p_actor, jsonb_build_object('practice', true));
  return public.save_invoice(v_id, 1, coalesce(p_fields, '{}'::jsonb) || jsonb_build_object('inquiry_id', null, 'client_session_id', null),
                             p_items, p_schedule, p_actor);
end $$;

-- A new practice contract, optionally the replacement for another practice contract.
create or replace function public.create_practice_contract(p_fields jsonb, p_supersedes_id uuid default null, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v_id uuid;
begin
  insert into public.contracts (is_practice, contract_number, supersedes_id)
  values (true, nextval('public.practice_contract_number_seq'), p_supersedes_id) returning id into v_id;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v_id, 'created', p_actor, jsonb_build_object('practice', true));
  return public.save_contract(v_id, 1, coalesce(p_fields, '{}'::jsonb) || jsonb_build_object('inquiry_id', null), p_actor);
end $$;

-- One simulated payment on a practice invoice. The invoice row is locked, and
-- the same key always returns the first payment instead of a second one.
create or replace function public.record_practice_invoice_payment(
  p_invoice_id uuid, p_amount_cents integer, p_method text, p_paid_at timestamptz, p_payment_type text,
  p_note text, p_idempotency_key text, p_allow_overpayment boolean default false, p_actor text default 'admin'
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  v_paid bigint; v_existing bigint; v_payment_id bigint;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if not v.is_practice then raise exception 'practice_payment_real_invoice'; end if;
  if v.status <> 'sent' then raise exception 'invoice_not_issued'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'invoice_payment_invalid_amount'; end if;
  if coalesce(p_idempotency_key, '') = '' then raise exception 'invoice_payment_missing_key'; end if;

  select id into v_existing from public.invoice_practice_payments where invoice_id = v.id and idempotency_key = p_idempotency_key;
  if v_existing is not null then
    return jsonb_build_object('payment_id', v_existing, 'duplicate', true, 'paid_cents', public.invoice_paid_cents(v.id), 'total_cents', v.total_cents);
  end if;

  v_paid := public.invoice_paid_cents(v.id);
  if p_amount_cents > v.total_cents - v_paid and not coalesce(p_allow_overpayment, false) then
    raise exception 'invoice_overpayment';
  end if;

  insert into public.invoice_practice_payments (invoice_id, amount_cents, method, payment_type, note, paid_at, idempotency_key)
  values (v.id, p_amount_cents, coalesce(p_method, ''), coalesce(p_payment_type, 'other'), coalesce(p_note, ''), p_paid_at, p_idempotency_key)
  returning id into v_payment_id;
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (v.id, 'payment_recorded', coalesce(p_actor, 'admin'),
          jsonb_build_object('payment_id', v_payment_id, 'amount_cents', p_amount_cents, 'method', p_method, 'source', 'practice', 'practice', true));

  return jsonb_build_object('payment_id', v_payment_id, 'duplicate', false,
                            'paid_cents', v_paid + p_amount_cents, 'total_cents', v.total_cents);
end $$;

-- Takes a simulated payment off a practice invoice. The row is kept as "voided".
create or replace function public.reverse_practice_invoice_payment(p_invoice_id uuid, p_payment_id bigint, p_reason text, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v_status text; v_amount integer;
begin
  perform 1 from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  select status, amount_cents into v_status, v_amount from public.invoice_practice_payments
   where id = p_payment_id and invoice_id = p_invoice_id for update;
  if not found then raise exception 'invoice_payment_not_found'; end if;
  if v_status <> 'active' then raise exception 'invoice_payment_not_active'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'invoice_reversal_needs_reason'; end if;

  update public.invoice_practice_payments set status = 'voided' where id = p_payment_id;
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (p_invoice_id, 'payment_voided', coalesce(p_actor, 'admin'),
          jsonb_build_object('payment_id', p_payment_id, 'amount_cents', v_amount, 'reason', p_reason, 'practice', true));
  return jsonb_build_object('payment_id', p_payment_id, 'inquiry_id', null, 'paid_cents', public.invoice_paid_cents(p_invoice_id));
end $$;

-- ── access: server only ─────────────────────────────────────────────────────
revoke all on public.invoice_practice_payments from anon, authenticated;
grant select, insert, update on public.invoice_practice_payments to service_role;
revoke delete, truncate on public.invoice_practice_payments from service_role;
alter table public.invoice_practice_payments enable row level security;
alter table public.invoice_practice_payments force row level security;

revoke all on sequence public.practice_invoice_number_seq, public.practice_contract_number_seq from public, anon, authenticated;
grant usage, select on sequence public.practice_invoice_number_seq, public.practice_contract_number_seq to service_role;

do $$
declare
  fn text;
begin
  foreach fn in array array[
    'public.invoices_practice_guard()',
    'public.contracts_practice_guard()',
    'public.payments_refuse_practice_invoice()',
    'public.invoice_payment_reports_refuse_practice()',
    'public.invoice_practice_payments_guard()',
    'public.practice_mail_recipient_guard()',
    'public.create_practice_invoice(jsonb, jsonb, jsonb, text)',
    'public.create_practice_contract(jsonb, uuid, text)',
    'public.record_practice_invoice_payment(uuid, integer, text, timestamptz, text, text, text, boolean, text)',
    'public.reverse_practice_invoice_payment(uuid, bigint, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end $$;
