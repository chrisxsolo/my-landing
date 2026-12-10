-- Native invoices (2026-12-09): the CRM's own invoices, payment schedules and
-- client links, so a booking no longer needs a Pixieset invoice.
--
-- Money is integer cents everywhere. The existing `payments` ledger stays the
-- one record of money received: an invoice's payments are ledger rows that
-- carry its id, so revenue is never counted twice. An issued invoice keeps its
-- own line prices; nothing here reads the rate card.
--
-- Invariants the database holds on its own:
--   * total = subtotal - discounts + tax, on every row
--   * an issued invoice's schedule adds up to its total
--   * an issued invoice is never deleted, only voided
--   * invoice_events is append-only for the application role
--   * a payment is recorded once per idempotency key (ledger fingerprint)
--
-- Additive and idempotent. Service role only: every table has RLS forced and
-- no policies, and the public invoice page reads through the server after it
-- has verified a signed link.

create sequence if not exists public.invoice_number_seq start with 2001;

-- ── settings (singleton) ────────────────────────────────────────────────────
create table if not exists public.invoice_settings (
  id                     smallint primary key default 1,
  business_name          text not null default 'SoloXSnaps',
  contact_email          text not null default '',
  contact_phone          text not null default '',
  banner_image_url       text not null default '',
  accepted_methods       text[] not null default '{}',
  recipient_name         text not null default '',
  zelle_recipient        text not null default '',
  zelle_qr_url           text not null default '',
  venmo_username         text not null default '',
  venmo_link             text not null default '',
  venmo_qr_url           text not null default '',
  payment_instructions   text not null default '',
  reference_instructions text not null default '',
  default_tax_rate_bps   integer not null default 0 check (default_tax_rate_bps between 0 and 2500),
  retainer_due_days      integer not null default 2 check (retainer_due_days between 0 and 60),
  reminders_enabled      boolean not null default false,
  updated_at             timestamptz not null default now(),
  constraint invoice_settings_singleton check (id = 1),
  constraint invoice_settings_methods check (accepted_methods <@ array['zelle', 'venmo']::text[])
);

insert into public.invoice_settings (id) values (1)
on conflict (id) do nothing;

-- ── invoices ────────────────────────────────────────────────────────────────
-- The client's name and email are copied onto the invoice, and the links to
-- the inquiry and portal session are "set null": deleting a client record
-- never removes or blanks a financial record.
create table if not exists public.invoices (
  id                uuid primary key default gen_random_uuid(),
  invoice_number    integer not null default nextval('public.invoice_number_seq'),
  inquiry_id        bigint references public.inquiries(id) on delete set null,
  client_session_id uuid references public.client_sessions(id) on delete set null,
  status            text not null default 'draft' check (status in ('draft', 'sent', 'void')),
  client_name       text not null default '',
  client_email      text not null default '',
  client_phone      text not null default '',
  service_key       text not null default '',
  service_label     text not null default '',
  session_date      date,
  session_time      text not null default '',
  location          text not null default '',
  city              text not null default '',
  county            text not null default '',
  issue_date        date not null default ((now() at time zone 'America/Los_Angeles')::date),
  due_date          date,
  currency          text not null default 'USD' check (currency = 'USD'),
  notes             text not null default '' check (length(notes) <= 4000),
  internal_notes    text not null default '' check (length(internal_notes) <= 4000),
  tax_rate_bps      integer not null default 0 check (tax_rate_bps between 0 and 2500),
  subtotal_cents    integer not null default 0 check (subtotal_cents >= 0),
  discount_cents    integer not null default 0 check (discount_cents >= 0),
  tax_cents         integer not null default 0 check (tax_cents >= 0),
  total_cents       integer not null default 0 check (total_cents between 0 and 10000000),
  review_reasons    jsonb not null default '[]'::jsonb,
  pricing_snapshot  jsonb,
  link_version      integer not null default 1,
  link_expires_at   timestamptz,
  sent_at           timestamptz,
  first_viewed_at   timestamptz,
  last_viewed_at    timestamptz,
  view_count        integer not null default 0,
  voided_at         timestamptz,
  void_reason       text,
  revision          integer not null default 1,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint invoices_number_unique unique (invoice_number),
  constraint invoices_total_reconciles check (total_cents = subtotal_cents - discount_cents + tax_cents)
);

create index if not exists invoices_inquiry_idx on public.invoices (inquiry_id);
create index if not exists invoices_status_idx on public.invoices (status, created_at desc);

comment on table public.invoices is
  'Native CRM invoices. Line prices are stored per invoice and never re-read from the rate card.';

create table if not exists public.invoice_items (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references public.invoices(id) on delete cascade,
  position    integer not null check (position >= 1),
  kind        text not null check (kind in ('package', 'add_on', 'travel', 'custom', 'discount')),
  catalog_key text not null default '',
  name        text not null check (length(name) <= 200),
  description text not null default '' check (length(description) <= 2000),
  quantity    integer not null check (quantity between 1 and 999),
  unit_cents  integer not null check (unit_cents between 0 and 10000000),
  constraint invoice_items_position unique (invoice_id, position)
);

create table if not exists public.invoice_schedule (
  id           uuid primary key default gen_random_uuid(),
  invoice_id   uuid not null references public.invoices(id) on delete cascade,
  position     integer not null check (position >= 1),
  kind         text not null check (kind in ('retainer', 'balance', 'installment', 'full')),
  label        text not null check (length(label) between 1 and 120),
  amount_cents integer not null check (amount_cents between 1 and 10000000),
  due_date     date,
  constraint invoice_schedule_position unique (invoice_id, position)
);

-- ── audit trail (append-only) ───────────────────────────────────────────────
create table if not exists public.invoice_events (
  id         bigint generated always as identity primary key,
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  kind       text not null check (length(kind) between 1 and 60),
  actor      text not null default 'system',
  detail     jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists invoice_events_invoice_idx on public.invoice_events (invoice_id, id);

comment on table public.invoice_events is
  'Append-only history of an invoice: saves, issue, views, emails, payments, reversals, void.';

-- ── email log: one row per send attempt, unique per idempotency key ─────────
create table if not exists public.invoice_emails (
  id               uuid primary key default gen_random_uuid(),
  invoice_id       uuid not null references public.invoices(id) on delete cascade,
  kind             text not null check (kind in ('invoice', 'reminder', 'receipt')),
  idempotency_key  text not null check (length(idempotency_key) between 8 and 120),
  to_email         text not null,
  subject          text not null,
  status           text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  gmail_message_id text,
  error            text check (error is null or length(error) <= 1000),
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  constraint invoice_emails_idempotency_key unique (idempotency_key)
);

create index if not exists invoice_emails_invoice_idx on public.invoice_emails (invoice_id, created_at desc);

-- ── the ledger learns which invoice a payment belongs to ────────────────────
-- "restrict": an invoice that has ledger payments cannot be deleted.
alter table public.payments
  add column if not exists invoice_id uuid references public.invoices(id) on delete restrict;

create index if not exists payments_invoice_idx on public.payments (invoice_id) where invoice_id is not null;

-- ── triggers ────────────────────────────────────────────────────────────────
create or replace trigger invoices_set_updated_at
before update on public.invoices
for each row execute function public.set_updated_at();

create or replace trigger invoice_settings_set_updated_at
before update on public.invoice_settings
for each row execute function public.set_updated_at();

-- An invoice that was ever issued is a business record: void it, never delete it.
create or replace function public.invoices_block_issued_delete()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status <> 'draft' or old.sent_at is not null then
    raise exception 'invoice_issued_cannot_be_deleted';
  end if;
  return old;
end $$;

create or replace trigger invoices_block_issued_delete
before delete on public.invoices
for each row execute function public.invoices_block_issued_delete();

-- A payment that lands on a booking with exactly one issued invoice still
-- owing money belongs to that invoice. Anything less clear is left unattached
-- for a person. This runs inside ledger inserts made by Sync All and manual
-- entry, so it must never be the reason one fails: every error is swallowed.
create or replace function public.payments_attach_open_invoice()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_open uuid[];
begin
  if new.invoice_id is not null or new.inquiry_id is null or new.status <> 'active' then
    return new;
  end if;
  select array_agg(i.id) into v_open
    from public.invoices i
   where i.inquiry_id = new.inquiry_id
     and i.status = 'sent'
     and i.total_cents > coalesce((select sum(p.amount_cents) from public.payments p
                                    where p.invoice_id = i.id and p.status = 'active'), 0);
  if coalesce(array_length(v_open, 1), 0) = 1 then
    new.invoice_id := v_open[1];
  end if;
  return new;
exception when others then
  return new;
end $$;

create or replace trigger payments_attach_open_invoice
before insert on public.payments
for each row execute function public.payments_attach_open_invoice();

-- Every change to an invoice's payments is written to its history, whichever
-- screen or sync made it. A reason set by reverse_invoice_payment is carried
-- in a transaction-local setting.
create or replace function public.payments_log_invoice_event()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_reason text := nullif(current_setting('app.invoice_event_reason', true), '');
  v_actor  text := coalesce(nullif(current_setting('app.invoice_event_actor', true), ''), 'system');
begin
  if tg_op = 'INSERT' then
    if new.invoice_id is not null then
      insert into public.invoice_events (invoice_id, kind, actor, detail)
      values (new.invoice_id, 'payment_recorded', v_actor,
              jsonb_build_object('payment_id', new.id, 'amount_cents', new.amount_cents, 'method', new.method, 'source', new.source));
    end if;
    return new;
  end if;
  if new.invoice_id is distinct from old.invoice_id then
    if old.invoice_id is not null then
      insert into public.invoice_events (invoice_id, kind, actor, detail)
      values (old.invoice_id, 'payment_detached', v_actor, jsonb_build_object('payment_id', new.id, 'amount_cents', new.amount_cents));
    end if;
    if new.invoice_id is not null then
      insert into public.invoice_events (invoice_id, kind, actor, detail)
      values (new.invoice_id, 'payment_attached', v_actor, jsonb_build_object('payment_id', new.id, 'amount_cents', new.amount_cents, 'method', new.method));
    end if;
  elsif new.invoice_id is not null and new.status is distinct from old.status then
    insert into public.invoice_events (invoice_id, kind, actor, detail)
    values (new.invoice_id, 'payment_' || new.status, v_actor,
            jsonb_build_object('payment_id', new.id, 'amount_cents', new.amount_cents, 'reason', v_reason));
  end if;
  return new;
exception when others then
  return new;
end $$;

create or replace trigger payments_log_invoice_event
after insert or update of status, invoice_id on public.payments
for each row execute function public.payments_log_invoice_event();

-- ── functions (each is one transaction) ─────────────────────────────────────
create or replace function public.invoice_paid_cents(p_invoice_id uuid)
returns bigint language sql stable set search_path = public as $$
  select coalesce(sum(amount_cents), 0)::bigint from public.payments
   where invoice_id = p_invoice_id and status = 'active';
$$;

-- The invoice as it stands: what a revision archives before it changes anything.
create or replace function public.invoice_document(p_invoice_id uuid)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'invoice', to_jsonb(i) - 'pricing_snapshot',
    'items', coalesce((select jsonb_agg(to_jsonb(it) order by it.position) from public.invoice_items it where it.invoice_id = i.id), '[]'::jsonb),
    'schedule', coalesce((select jsonb_agg(to_jsonb(s) order by s.position) from public.invoice_schedule s where s.invoice_id = i.id), '[]'::jsonb))
  from public.invoices i where i.id = p_invoice_id;
$$;

-- Creates (p_id null) or replaces an invoice's fields, lines and schedule and
-- recomputes its totals from the lines. p_expected_revision makes a save from
-- a stale editor fail instead of overwriting newer work. Saving an issued
-- invoice first archives the version the client was sent.
create or replace function public.save_invoice(
  p_id uuid, p_expected_revision integer, p_fields jsonb, p_items jsonb, p_schedule jsonb, p_actor text default 'admin'
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  v_created boolean := p_id is null;
  v_sub bigint; v_disc bigint; v_tax bigint; v_total bigint; v_sched bigint;
  v_rate integer := coalesce((p_fields->>'tax_rate_bps')::integer, 0);
begin
  if v_created then
    insert into public.invoices default values returning * into v;
  else
    select * into v from public.invoices where id = p_id for update;
    if not found then raise exception 'invoice_not_found'; end if;
    if v.revision <> p_expected_revision then raise exception 'invoice_conflict'; end if;
    if v.status = 'void' then raise exception 'invoice_void'; end if;
    if v.status = 'sent' then
      insert into public.invoice_events (invoice_id, kind, actor, detail)
      values (v.id, 'revised', p_actor, jsonb_build_object('previous', public.invoice_document(v.id)));
    end if;
  end if;

  delete from public.invoice_items where invoice_id = v.id;
  insert into public.invoice_items (invoice_id, position, kind, catalog_key, name, description, quantity, unit_cents)
  select v.id, e.pos, e.item->>'kind', coalesce(e.item->>'catalog_key', ''), coalesce(e.item->>'name', ''),
         coalesce(e.item->>'description', ''), (e.item->>'quantity')::integer, (e.item->>'unit_cents')::integer
    from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality as e(item, pos);

  delete from public.invoice_schedule where invoice_id = v.id;
  insert into public.invoice_schedule (invoice_id, position, kind, label, amount_cents, due_date)
  select v.id, e.pos, e.row->>'kind', e.row->>'label', (e.row->>'amount_cents')::integer, nullif(e.row->>'due_date', '')::date
    from jsonb_array_elements(coalesce(p_schedule, '[]'::jsonb)) with ordinality as e(row, pos);

  select coalesce(sum(quantity::bigint * unit_cents) filter (where kind <> 'discount'), 0),
         coalesce(sum(quantity::bigint * unit_cents) filter (where kind = 'discount'), 0)
    into v_sub, v_disc from public.invoice_items where invoice_id = v.id;
  if v_disc > v_sub then raise exception 'invoice_discount_exceeds_subtotal'; end if;
  v_tax := round((v_sub - v_disc) * v_rate / 10000.0);
  v_total := v_sub - v_disc + v_tax;
  if v_total > 10000000 then raise exception 'invoice_total_too_large'; end if;

  if v.status = 'sent' then
    select coalesce(sum(amount_cents), 0) into v_sched from public.invoice_schedule where invoice_id = v.id;
    if v_sched <> v_total then raise exception 'invoice_schedule_mismatch'; end if;
    if v_total < public.invoice_paid_cents(v.id) then raise exception 'invoice_total_below_paid'; end if;
  end if;

  update public.invoices set
    inquiry_id        = nullif(p_fields->>'inquiry_id', '')::bigint,
    client_session_id = nullif(p_fields->>'client_session_id', '')::uuid,
    client_name       = coalesce(p_fields->>'client_name', ''),
    client_email      = lower(coalesce(p_fields->>'client_email', '')),
    client_phone      = coalesce(p_fields->>'client_phone', ''),
    service_key       = coalesce(p_fields->>'service_key', ''),
    service_label     = coalesce(p_fields->>'service_label', ''),
    session_date      = nullif(p_fields->>'session_date', '')::date,
    session_time      = coalesce(p_fields->>'session_time', ''),
    location          = coalesce(p_fields->>'location', ''),
    city              = coalesce(p_fields->>'city', ''),
    county            = coalesce(p_fields->>'county', ''),
    issue_date        = coalesce(nullif(p_fields->>'issue_date', '')::date, issue_date),
    due_date          = nullif(p_fields->>'due_date', '')::date,
    notes             = coalesce(p_fields->>'notes', ''),
    internal_notes    = coalesce(p_fields->>'internal_notes', ''),
    review_reasons    = coalesce(p_fields->'review_reasons', '[]'::jsonb),
    pricing_snapshot  = case when p_fields ? 'pricing_snapshot' then p_fields->'pricing_snapshot' else pricing_snapshot end,
    tax_rate_bps      = v_rate,
    subtotal_cents    = v_sub,
    discount_cents    = v_disc,
    tax_cents         = v_tax,
    total_cents       = v_total,
    revision          = case when v_created then 1 else revision + 1 end
  where id = v.id
  returning * into v;

  if v_created or v.status = 'draft' then
    insert into public.invoice_events (invoice_id, kind, actor, detail)
    values (v.id, case when v_created then 'created' else 'saved' end, p_actor, jsonb_build_object('total_cents', v.total_cents));
  end if;
  return jsonb_build_object('id', v.id, 'invoice_number', v.invoice_number, 'revision', v.revision, 'total_cents', v.total_cents);
end $$;

-- Draft to issued. Refuses an invoice a client should not receive: no client,
-- a line without a name, no total, or a schedule that does not add up.
-- Issuing twice is harmless: the second call reports the invoice as it is.
create or replace function public.issue_invoice(p_id uuid, p_link_days integer default 365, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  v_sched bigint; v_rows integer;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.status = 'void' then raise exception 'invoice_void'; end if;
  if v.status = 'sent' then
    return jsonb_build_object('id', v.id, 'status', v.status, 'already_issued', true);
  end if;
  if btrim(v.client_name) = '' then raise exception 'invoice_missing_client_name'; end if;
  if v.client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'invoice_missing_client_email'; end if;
  if not exists (select 1 from public.invoice_items where invoice_id = v.id and kind <> 'discount') then raise exception 'invoice_no_items'; end if;
  if exists (select 1 from public.invoice_items where invoice_id = v.id and btrim(name) = '') then raise exception 'invoice_item_missing_name'; end if;
  if v.total_cents <= 0 then raise exception 'invoice_no_total'; end if;
  if jsonb_array_length(v.review_reasons) > 0 then raise exception 'invoice_needs_review'; end if;
  select coalesce(sum(amount_cents), 0), count(*) into v_sched, v_rows from public.invoice_schedule where invoice_id = v.id;
  if v_rows = 0 or v_sched <> v.total_cents then raise exception 'invoice_schedule_mismatch'; end if;

  update public.invoices set status = 'sent', sent_at = now(),
         link_expires_at = now() + make_interval(days => greatest(coalesce(p_link_days, 365), 1))
   where id = v.id returning * into v;
  if v.inquiry_id is not null then
    update public.inquiries set invoice_sent_at = coalesce(invoice_sent_at, now()) where id = v.inquiry_id;
  end if;
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (v.id, 'issued', p_actor, jsonb_build_object('total_cents', v.total_cents));
  return jsonb_build_object('id', v.id, 'status', v.status, 'already_issued', false);
end $$;

-- One ledger row for money received on an invoice. The invoice row is locked,
-- so two recordings cannot both pass the balance check, and the fingerprint
-- makes a repeated request return the first payment instead of a second one.
create or replace function public.record_invoice_payment(
  p_invoice_id uuid, p_amount_cents integer, p_method text, p_paid_at timestamptz, p_payment_type text,
  p_note text, p_fingerprint text, p_source_txn_id text, p_allow_overpayment boolean default false, p_actor text default 'admin'
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  v_paid bigint; v_existing bigint; v_payment_id bigint;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.status <> 'sent' then raise exception 'invoice_not_issued'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'invoice_payment_invalid_amount'; end if;
  if coalesce(p_fingerprint, '') = '' then raise exception 'invoice_payment_missing_key'; end if;

  select id into v_existing from public.payments where fingerprint = p_fingerprint limit 1;
  if v_existing is not null then
    return jsonb_build_object('payment_id', v_existing, 'duplicate', true, 'paid_cents', public.invoice_paid_cents(v.id), 'total_cents', v.total_cents);
  end if;

  v_paid := public.invoice_paid_cents(v.id);
  if p_amount_cents > v.total_cents - v_paid and not coalesce(p_allow_overpayment, false) then
    raise exception 'invoice_overpayment';
  end if;

  perform set_config('app.invoice_event_actor', coalesce(p_actor, 'admin'), true);
  insert into public.payments (
    inquiry_id, invoice_id, client_name, client_email, amount, amount_cents, method, payment_type, invoice, note,
    source, status, paid_at, session_date, fingerprint, source_txn_id, imported_at, reconciliation_status, reconciled_at
  ) values (
    v.inquiry_id, v.id, v.client_name, v.client_email, '$' || to_char(p_amount_cents / 100.0, 'FM999999990.00'), p_amount_cents,
    p_method, p_payment_type, v.invoice_number::text, coalesce(p_note, ''),
    'auto', 'active', p_paid_at, v.session_date, p_fingerprint, coalesce(p_source_txn_id, ''), now(), 'confirmed', now()
  ) returning id into v_payment_id;

  return jsonb_build_object('payment_id', v_payment_id, 'duplicate', false,
                            'paid_cents', v_paid + p_amount_cents, 'total_cents', v.total_cents);
end $$;

-- Takes a wrongly recorded payment off the invoice. The ledger row is kept as
-- "voided" and the reason goes into the invoice's history.
create or replace function public.reverse_invoice_payment(p_invoice_id uuid, p_payment_id bigint, p_reason text, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v_status text; v_inquiry bigint;
begin
  perform 1 from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  select status, inquiry_id into v_status, v_inquiry from public.payments
   where id = p_payment_id and invoice_id = p_invoice_id for update;
  if not found then raise exception 'invoice_payment_not_found'; end if;
  if v_status <> 'active' then raise exception 'invoice_payment_not_active'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'invoice_reversal_needs_reason'; end if;

  perform set_config('app.invoice_event_reason', p_reason, true);
  perform set_config('app.invoice_event_actor', coalesce(p_actor, 'admin'), true);
  update public.payments set status = 'voided' where id = p_payment_id;
  return jsonb_build_object('payment_id', p_payment_id, 'inquiry_id', v_inquiry, 'paid_cents', public.invoice_paid_cents(p_invoice_id));
end $$;

-- Applies a payment already in the ledger for the same booking to an invoice.
create or replace function public.attach_invoice_payment(p_invoice_id uuid, p_payment_id bigint, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  v_pay public.payments%rowtype;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.status <> 'sent' then raise exception 'invoice_not_issued'; end if;
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found or v_pay.status <> 'active' then raise exception 'invoice_payment_not_found'; end if;
  if v_pay.invoice_id is not null then raise exception 'invoice_payment_already_attached'; end if;
  if v.inquiry_id is null or v_pay.inquiry_id is distinct from v.inquiry_id then raise exception 'invoice_payment_other_booking'; end if;

  perform set_config('app.invoice_event_actor', coalesce(p_actor, 'admin'), true);
  update public.payments set invoice_id = v.id where id = p_payment_id;
  return jsonb_build_object('payment_id', p_payment_id, 'paid_cents', public.invoice_paid_cents(v.id));
end $$;

-- Voids an invoice. Money recorded against it has to be reversed first, so a
-- void never hides a payment.
create or replace function public.void_invoice(p_id uuid, p_reason text, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.status = 'void' then return jsonb_build_object('id', v.id, 'status', 'void'); end if;
  if public.invoice_paid_cents(v.id) > 0 then raise exception 'invoice_has_payments'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'invoice_void_needs_reason'; end if;
  update public.invoices set status = 'void', voided_at = now(), void_reason = p_reason where id = v.id;
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (v.id, 'voided', p_actor, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('id', v.id, 'status', 'void');
end $$;

-- A client opened the invoice. The first view is written to the history.
create or replace function public.record_invoice_view(p_id uuid)
returns void language plpgsql set search_path = public as $$
declare
  v_first boolean;
begin
  update public.invoices
     set first_viewed_at = coalesce(first_viewed_at, now()), last_viewed_at = now(), view_count = view_count + 1
   where id = p_id and status = 'sent'
   returning view_count = 1 into v_first;
  if v_first then
    insert into public.invoice_events (invoice_id, kind, actor) values (p_id, 'viewed', 'client');
  end if;
end $$;

-- Replaces the client link: links signed with the old version stop working.
create or replace function public.rotate_invoice_link(p_id uuid, p_link_days integer default 365, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
begin
  update public.invoices set link_version = link_version + 1,
         link_expires_at = now() + make_interval(days => greatest(coalesce(p_link_days, 365), 1))
   where id = p_id returning * into v;
  if not found then raise exception 'invoice_not_found'; end if;
  insert into public.invoice_events (invoice_id, kind, actor) values (v.id, 'link_rotated', p_actor);
  return jsonb_build_object('id', v.id, 'link_version', v.link_version, 'link_expires_at', v.link_expires_at);
end $$;

-- ── privileges ──────────────────────────────────────────────────────────────
-- Service role only. A new table gets no service_role grant by default on the
-- local test database, so the grants are spelled out here.
do $$
declare t text;
begin
  foreach t in array array['invoice_settings', 'invoices', 'invoice_items', 'invoice_schedule', 'invoice_events', 'invoice_emails'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- The history can be added to and read, never edited or removed, by the app.
revoke update, delete, truncate on public.invoice_events from service_role;

revoke all on sequence public.invoice_number_seq from anon, authenticated;
grant usage, select on sequence public.invoice_number_seq to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'invoice_paid_cents(uuid)', 'invoice_document(uuid)',
    'save_invoice(uuid, integer, jsonb, jsonb, jsonb, text)', 'issue_invoice(uuid, integer, text)',
    'record_invoice_payment(uuid, integer, text, timestamptz, text, text, text, text, boolean, text)',
    'reverse_invoice_payment(uuid, bigint, text, text)', 'attach_invoice_payment(uuid, bigint, text)',
    'void_invoice(uuid, text, text)', 'record_invoice_view(uuid)', 'rotate_invoice_link(uuid, integer, text)',
    'invoices_block_issued_delete()', 'payments_attach_open_invoice()', 'payments_log_invoice_event()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
