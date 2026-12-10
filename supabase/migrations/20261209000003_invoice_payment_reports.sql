-- Client payment reports (2026-12-09): "I've sent my payment" on an invoice.
--
-- A report is a client's CLAIM that they sent money. It is never money:
-- nothing here writes to `payments`, changes an invoice's balance, or touches
-- a booking. The photographer checks their Zelle or Venmo, records the payment
-- through the existing record_invoice_payment path, and the report is then
-- marked verified against that ledger row (or dismissed).
--
-- The row is also its own notification job: the studio is emailed once per
-- report, with a lease, bounded attempts and a back-off, so a saved report is
-- never lost because an email failed.
--
-- Invariants the database holds on its own:
--   * a report can only be filed on an issued invoice that still owes money,
--     through its current, unexpired client link, for a method on offer
--   * one row per (invoice, idempotency key); the same key with different
--     content is refused
--   * an identical report that is still pending is returned, not duplicated,
--     unless the client says it is a separate transfer
--   * at most a few open reports and a few reports a day per invoice
--   * one ledger payment verifies at most one report
--   * every filing, verification, dismissal and notice outcome is written to
--     the append-only invoice history
--
-- Additive and idempotent. Service role only: RLS is forced with no policies.

create table if not exists public.invoice_payment_reports (
  id                           uuid primary key default gen_random_uuid(),
  invoice_id                   uuid not null references public.invoices(id) on delete cascade,
  idempotency_key              uuid not null,
  method                       text not null check (method in ('zelle', 'venmo')),
  amount_cents                 integer not null check (amount_cents between 1 and 10000000),
  payer_name                   text not null default '' check (length(payer_name) <= 120),
  reference                    text not null default '' check (length(reference) <= 120),
  -- Review state. Deliberately not one of the invoice or ledger statuses.
  status                       text not null default 'pending' check (status in ('pending', 'verified', 'dismissed')),
  reported_at                  timestamptz not null default now(),
  reviewed_at                  timestamptz,
  reviewed_by                  text,
  review_note                  text check (review_note is null or length(review_note) <= 500),
  -- The verified ledger payment. "set null": removing a ledger row never removes a report.
  payment_id                   bigint references public.payments(id) on delete set null,
  -- The studio notice for this report.
  notification_status          text not null default 'queued'
                               check (notification_status in ('queued', 'sending', 'sent', 'failed', 'exhausted')),
  notification_attempts        integer not null default 0 check (notification_attempts >= 0),
  notification_next_attempt_at timestamptz not null default now(),
  notification_lease_until     timestamptz,
  notification_sent_at         timestamptz,
  notification_provider_id     text check (notification_provider_id is null or length(notification_provider_id) <= 200),
  notification_error           text check (notification_error is null or length(notification_error) <= 500),
  constraint invoice_payment_reports_idempotency unique (invoice_id, idempotency_key),
  constraint invoice_payment_reports_review_stamp check ((status = 'pending') = (reviewed_at is null))
);

create index if not exists invoice_payment_reports_invoice_idx
  on public.invoice_payment_reports (invoice_id, reported_at desc);
create index if not exists invoice_payment_reports_pending_idx
  on public.invoice_payment_reports (invoice_id) where status = 'pending';
create index if not exists invoice_payment_reports_notice_idx
  on public.invoice_payment_reports (notification_next_attempt_at) where notification_status in ('queued', 'failed', 'sending');
create unique index if not exists invoice_payment_reports_payment_once
  on public.invoice_payment_reports (payment_id) where payment_id is not null;

comment on table public.invoice_payment_reports is
  'A client''s unverified claim that they sent a payment on an invoice. Never revenue: only the payments ledger is.';

-- ── filing a report ─────────────────────────────────────────────────────────
-- The invoice row is locked, so a report cannot slip past a payment being
-- recorded, a void, an edit or a replaced link, and two tabs cannot both file
-- the same pending report.
create or replace function public.submit_invoice_payment_report(
  p_invoice_id uuid, p_link_version integer, p_idempotency_key uuid, p_method text, p_amount_cents integer,
  p_payer_name text, p_reference text, p_separate boolean default false, p_max_pending integer default 3, p_max_daily integer default 8
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.invoices%rowtype;
  r public.invoice_payment_reports%rowtype;
  v_payer text := btrim(coalesce(p_payer_name, ''));
  v_reference text := btrim(coalesce(p_reference, ''));
  v_outstanding bigint;
  v_offered boolean;
begin
  select * into v from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.link_version is distinct from p_link_version or (v.link_expires_at is not null and v.link_expires_at < now()) then
    raise exception 'payment_report_link_invalid';
  end if;
  if p_idempotency_key is null then raise exception 'payment_report_missing_key'; end if;

  -- A repeated request gets the report it already made, whatever has happened to the invoice since.
  select * into r from public.invoice_payment_reports where invoice_id = v.id and idempotency_key = p_idempotency_key;
  if found then
    if r.method is distinct from p_method or r.amount_cents is distinct from p_amount_cents
       or r.payer_name <> v_payer or r.reference <> v_reference then
      raise exception 'payment_report_key_reused';
    end if;
    return jsonb_build_object('outcome', 'replayed', 'report', to_jsonb(r));
  end if;

  if v.status <> 'sent' then raise exception 'payment_report_not_payable'; end if;
  if not exists (select 1 from public.invoice_schedule where invoice_id = v.id) then raise exception 'payment_report_not_payable'; end if;
  if p_amount_cents is null or p_amount_cents <= 0 then raise exception 'payment_report_invalid_amount'; end if;
  if length(v_payer) > 120 or length(v_reference) > 120 then raise exception 'payment_report_invalid_text'; end if;

  select (p_method = 'zelle' and 'zelle' = any (s.accepted_methods) and btrim(s.zelle_recipient) <> '')
      or (p_method = 'venmo' and 'venmo' = any (s.accepted_methods) and btrim(s.venmo_username) <> '')
    into v_offered from public.invoice_settings s where s.id = 1;
  if not coalesce(v_offered, false) then raise exception 'payment_report_method_unavailable'; end if;

  v_outstanding := v.total_cents - public.invoice_paid_cents(v.id);
  if v_outstanding <= 0 then raise exception 'payment_report_nothing_owed'; end if;
  if p_amount_cents > v_outstanding then raise exception 'payment_report_over_balance'; end if;

  if not coalesce(p_separate, false) then
    select * into r from public.invoice_payment_reports
     where invoice_id = v.id and status = 'pending' and method = p_method and amount_cents = p_amount_cents
     order by reported_at desc limit 1;
    if found then
      return jsonb_build_object('outcome', 'duplicate_pending', 'report', to_jsonb(r));
    end if;
  end if;

  if (select count(*) from public.invoice_payment_reports where invoice_id = v.id and status = 'pending') >= greatest(coalesce(p_max_pending, 3), 1)
     or (select count(*) from public.invoice_payment_reports where invoice_id = v.id and reported_at > now() - interval '24 hours') >= greatest(coalesce(p_max_daily, 8), 1) then
    raise exception 'payment_report_too_many';
  end if;

  insert into public.invoice_payment_reports (invoice_id, idempotency_key, method, amount_cents, payer_name, reference)
  values (v.id, p_idempotency_key, p_method, p_amount_cents, v_payer, v_reference)
  returning * into r;

  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (v.id, 'payment_reported', 'client', jsonb_build_object('report_id', r.id, 'amount_cents', r.amount_cents, 'method', r.method));

  return jsonb_build_object('outcome', 'created', 'report', to_jsonb(r));
end $$;

-- ── reviewing a report ──────────────────────────────────────────────────────
-- "verified" ties the report to a payment that is ALREADY in the ledger on
-- this invoice; "dismissed" closes it. Neither writes money. Asking twice for
-- the same outcome is harmless, so a retry after a lost answer is safe.
create or replace function public.resolve_invoice_payment_report(
  p_invoice_id uuid, p_report_id uuid, p_resolution text, p_payment_id bigint default null, p_note text default null, p_actor text default 'admin'
) returns jsonb language plpgsql set search_path = public as $$
declare
  r public.invoice_payment_reports%rowtype;
  v_pay public.payments%rowtype;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  perform 1 from public.invoices where id = p_invoice_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  select * into r from public.invoice_payment_reports where id = p_report_id and invoice_id = p_invoice_id for update;
  if not found then raise exception 'payment_report_not_found'; end if;
  if p_resolution not in ('verified', 'dismissed') then raise exception 'payment_report_invalid_resolution'; end if;
  if p_resolution = 'verified' and p_payment_id is null then raise exception 'payment_report_payment_not_found'; end if;

  if r.status <> 'pending' then
    if r.status = p_resolution and (p_resolution = 'dismissed' or r.payment_id is not distinct from p_payment_id) then
      return jsonb_build_object('replayed', true, 'report', to_jsonb(r));
    end if;
    raise exception 'payment_report_already_resolved';
  end if;

  if p_resolution = 'verified' then
    select * into v_pay from public.payments where id = p_payment_id for update;
    if not found or v_pay.invoice_id is distinct from p_invoice_id then raise exception 'payment_report_payment_not_found'; end if;
    if v_pay.status <> 'active' then raise exception 'payment_report_payment_not_active'; end if;
    if exists (select 1 from public.invoice_payment_reports where payment_id = p_payment_id and id <> r.id) then
      raise exception 'payment_report_payment_taken';
    end if;
  end if;

  update public.invoice_payment_reports
     set status = p_resolution, reviewed_at = now(), reviewed_by = coalesce(p_actor, 'admin'), review_note = left(v_note, 500),
         payment_id = case when p_resolution = 'verified' then p_payment_id else null end
   where id = r.id
   returning * into r;

  insert into public.invoice_events (invoice_id, kind, actor, detail)
  values (p_invoice_id, 'payment_report_' || p_resolution, coalesce(p_actor, 'admin'),
          jsonb_strip_nulls(jsonb_build_object('report_id', r.id, 'amount_cents', r.amount_cents, 'method', r.method,
                                               'payment_id', r.payment_id, 'reason', v_note)));
  return jsonb_build_object('replayed', false, 'report', to_jsonb(r));
end $$;

-- ── the studio notice: claim, then settle ───────────────────────────────────
-- Claims notices that are due (or one named report), under a lease. A row is
-- claimed by exactly one caller: the lock is taken with SKIP LOCKED and the
-- state is rechecked. A notice whose last attempt died mid-send is picked up
-- again once its lease has run out; one that has used every attempt is retired
-- as "exhausted" and waits for a person. Only reports still waiting for review
-- are ever claimed. p_force is the admin's Retry button.
create or replace function public.claim_invoice_payment_report_notifications(
  p_report_id uuid default null, p_limit integer default 10, p_lease_seconds integer default 120,
  p_max_attempts integer default 6, p_force boolean default false
) returns setof public.invoice_payment_reports language plpgsql set search_path = public as $$
begin
  -- Invoice first, then report: the same lock order as filing and reviewing, so this can never deadlock with them.
  -- An invoice someone is working on right now is skipped and picked up on the next pass.
  with stale as (
    select r.id from public.invoice_payment_reports r join public.invoices i on i.id = r.invoice_id
     where r.notification_status = 'sending' and r.notification_lease_until < now() and r.notification_attempts >= p_max_attempts
       and (p_report_id is null or r.id = p_report_id) and not coalesce(p_force, false)
       for key share of i skip locked
  ), retired as (
    update public.invoice_payment_reports r
       set notification_status = 'exhausted', notification_lease_until = null,
           notification_error = coalesce(r.notification_error, 'The last attempt did not finish.')
      from stale where r.id = stale.id and r.notification_status = 'sending' and r.notification_lease_until < now()
    returning r.id, r.invoice_id, r.notification_attempts
  )
  insert into public.invoice_events (invoice_id, kind, actor, detail)
  select invoice_id, 'payment_report_notice_failed', 'system', jsonb_build_object('report_id', id, 'attempts', notification_attempts)
    from retired;

  return query
  with due as (
    select id from public.invoice_payment_reports
     where (p_report_id is null or id = p_report_id)
       -- A report the photographer has already closed needs no "please verify" email.
       and status = 'pending'
       and case when coalesce(p_force, false)
             then notification_status in ('queued', 'failed', 'exhausted')
               or (notification_status = 'sending' and notification_lease_until < now())
             else notification_attempts < p_max_attempts
              and ((notification_status in ('queued', 'failed') and notification_next_attempt_at <= now())
                or (notification_status = 'sending' and notification_lease_until < now()))
           end
     order by notification_next_attempt_at
     limit greatest(coalesce(p_limit, 10), 1)
     for update skip locked
  )
  update public.invoice_payment_reports r
     set notification_status = 'sending', notification_attempts = r.notification_attempts + 1,
         notification_lease_until = now() + make_interval(secs => greatest(coalesce(p_lease_seconds, 120), 10))
    from due where r.id = due.id
  returning r.*;
end $$;

-- Settles one attempt. A success always counts, even from a worker whose lease
-- had run out (the email did go). A failure counts only from the attempt that
-- still holds the claim, so a late failure cannot undo a later success.
create or replace function public.complete_invoice_payment_report_notification(
  p_report_id uuid, p_attempt integer, p_ok boolean, p_provider_id text default null, p_error text default null,
  p_retry_seconds integer default 300, p_max_attempts integer default 6
) returns jsonb language plpgsql set search_path = public as $$
declare
  r public.invoice_payment_reports%rowtype;
begin
  -- Invoice first, then report (see the claim): the audit line below needs the invoice anyway.
  perform 1 from public.invoices i join public.invoice_payment_reports x on x.invoice_id = i.id where x.id = p_report_id for key share of i;

  update public.invoice_payment_reports
     set notification_status = case when p_ok then 'sent' when notification_attempts >= p_max_attempts then 'exhausted' else 'failed' end,
         notification_sent_at = case when p_ok then now() else notification_sent_at end,
         notification_provider_id = case when p_ok then left(p_provider_id, 200) else notification_provider_id end,
         notification_error = case when p_ok then null else left(coalesce(p_error, 'The notice could not be sent.'), 500) end,
         notification_next_attempt_at = now() + make_interval(secs => greatest(coalesce(p_retry_seconds, 300), 0)),
         notification_lease_until = null
   where id = p_report_id and notification_status <> 'sent'
     and (p_ok or (notification_status = 'sending' and notification_attempts = p_attempt))
   returning * into r;
  if not found then return jsonb_build_object('settled', false); end if;

  if r.notification_status in ('sent', 'exhausted') then
    insert into public.invoice_events (invoice_id, kind, actor, detail)
    values (r.invoice_id, case when r.notification_status = 'sent' then 'payment_report_notified' else 'payment_report_notice_failed' end,
            'system', jsonb_build_object('report_id', r.id, 'attempts', r.notification_attempts));
  end if;
  return jsonb_build_object('settled', true, 'status', r.notification_status, 'attempts', r.notification_attempts);
end $$;

-- ── privileges ──────────────────────────────────────────────────────────────
-- Service role only, and it may add and update reports but never delete them.
revoke all on public.invoice_payment_reports from anon, authenticated;
grant select, insert, update on public.invoice_payment_reports to service_role;
revoke delete, truncate on public.invoice_payment_reports from service_role;
alter table public.invoice_payment_reports enable row level security;
alter table public.invoice_payment_reports force row level security;

do $$
declare f text;
begin
  foreach f in array array[
    'submit_invoice_payment_report(uuid, integer, uuid, text, integer, text, text, boolean, integer, integer)',
    'resolve_invoice_payment_report(uuid, uuid, text, bigint, text, text)',
    'claim_invoice_payment_report_notifications(uuid, integer, integer, integer, boolean)',
    'complete_invoice_payment_report_notification(uuid, integer, boolean, text, text, integer, integer)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ── the retry tick ──────────────────────────────────────────────────────────
-- The notice is sent the moment a report is saved; this only picks up the ones
-- that failed or never finished. It reuses the publication worker's Vault
-- entries (same host, same CRON_SECRET) with its own path, and makes no HTTP
-- call at all unless a notice is actually due.
create or replace function public.tick_invoice_payment_report_worker()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text; v_secret text; v_request bigint;
begin
  if not exists (
    select 1 from public.invoice_payment_reports
     where status = 'pending'
       and ((notification_status in ('queued', 'failed') and notification_next_attempt_at <= now())
         or (notification_status = 'sending' and notification_lease_until < now()))
  ) then
    return null;
  end if;
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'publication_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'publication_worker_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  v_url := replace(v_url, '/api/content-publishing/worker', '/api/invoice-payment-reports/worker');
  if v_url !~ '^https://(www\.)?soloxsnaps\.com/api/invoice-payment-reports/worker$' then
    return null;
  end if;
  select net.http_get(
    url := v_url,
    headers := jsonb_build_object('authorization', 'Bearer ' || v_secret, 'x-payment-report-tick', 'pg_cron'),
    timeout_milliseconds := 55000
  ) into v_request;
  return v_request;
end;
$$;

revoke all on function public.tick_invoice_payment_report_worker() from public, anon, authenticated;

-- Every two minutes. cron.schedule(name, …) replaces a job of the same name.
select cron.schedule('invoice-payment-report-tick', '*/2 * * * *', $$select public.tick_invoice_payment_report_worker()$$);
