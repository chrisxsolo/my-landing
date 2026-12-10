-- Rollback for 20261209000004_practice_documents.sql.
--
-- Step 1 always runs: it removes the two functions that create practice
-- documents and the one that records practice payments. After it, "Practice
-- invoice", "Practice contract" and recording a practice payment fail in the
-- admin; deploy the earlier build with it. Practice documents already there
-- stay marked and keep every protection.
--
-- Step 2 removes the rest (the flag, the guards, the practice payments table)
-- ONLY when no practice row exists at all. Dropping the flag while one exists
-- would turn it into a real invoice or contract, so the script refuses and
-- says so instead. Practice drafts can be cleared from the admin (Invoices or
-- Contracts > Practice > Clear). A practice document that was ever issued is
-- voided, not deleted, like any issued document: once one exists, step 2 stays
-- refused and the flag and guards remain for good. That is the safe outcome.
--
-- No real invoice, contract, payment or history row is touched either way.

drop function if exists public.create_practice_invoice(jsonb, jsonb, jsonb, text);
drop function if exists public.create_practice_contract(jsonb, uuid, text);
drop function if exists public.record_practice_invoice_payment(uuid, integer, text, timestamptz, text, text, text, boolean, text);

do $$
begin
  if exists (select 1 from public.invoices where is_practice) or exists (select 1 from public.contracts where is_practice) then
    raise notice 'Practice documents still exist: the practice flag, its guards and the practice payments table were kept. Only the functions that create practice documents and payments were removed.';
    return;
  end if;

  drop trigger if exists invoice_emails_practice_recipient on public.invoice_emails;
  drop trigger if exists contract_emails_practice_recipient on public.contract_emails;
  drop trigger if exists contract_verifications_practice_recipient on public.contract_verifications;
  drop function if exists public.practice_mail_recipient_guard();
  drop trigger if exists invoices_practice_guard on public.invoices;
  drop trigger if exists contracts_practice_guard on public.contracts;
  drop trigger if exists payments_refuse_practice_invoice on public.payments;
  drop trigger if exists invoice_payment_reports_refuse_practice on public.invoice_payment_reports;

  -- The figure every real invoice already had: ledger payments only.
  create or replace function public.invoice_paid_cents(p_invoice_id uuid)
  returns bigint language sql stable set search_path = public as $fn$
    select coalesce(sum(amount_cents), 0)::bigint from public.payments
     where invoice_id = p_invoice_id and status = 'active';
  $fn$;

  drop function if exists public.reverse_practice_invoice_payment(uuid, bigint, text, text);
  drop table if exists public.invoice_practice_payments;
  drop function if exists public.invoice_practice_payments_guard();
  drop function if exists public.invoices_practice_guard();
  drop function if exists public.contracts_practice_guard();
  drop function if exists public.payments_refuse_practice_invoice();
  drop function if exists public.invoice_payment_reports_refuse_practice();

  drop index if exists public.invoices_practice_idx;
  drop index if exists public.contracts_practice_idx;
  alter table public.invoices drop constraint if exists invoices_practice_number_range;
  alter table public.contracts drop constraint if exists contracts_practice_number_range;
  alter table public.invoices drop column if exists is_practice;
  alter table public.contracts drop column if exists is_practice;
  drop sequence if exists public.practice_invoice_number_seq;
  drop sequence if exists public.practice_contract_number_seq;
end $$;
