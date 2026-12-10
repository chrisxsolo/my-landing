-- Rollback for 20261209000001_native_invoices.sql.
-- Removes the native invoice tables and functions. Ledger payments are kept;
-- only their link to an invoice is dropped. Export invoices first: this is
-- not reversible.

-- Client payment reports (20261209000003) hang off these tables. Stop before
-- anything is dropped, rather than failing halfway on their foreign key.
do $$ begin
  if to_regclass('public.invoice_payment_reports') is not null then
    raise exception 'invoice_payment_reports exists: this rollback would remove the invoices its reports belong to. Nothing was changed.';
  end if;
end $$;

drop trigger if exists payments_log_invoice_event on public.payments;
drop trigger if exists payments_attach_open_invoice on public.payments;
drop function if exists public.payments_log_invoice_event();
drop function if exists public.payments_attach_open_invoice();

drop index if exists public.payments_invoice_idx;
alter table public.payments drop column if exists invoice_id;

drop function if exists public.rotate_invoice_link(uuid, integer, text);
drop function if exists public.record_invoice_view(uuid);
drop function if exists public.void_invoice(uuid, text, text);
drop function if exists public.attach_invoice_payment(uuid, bigint, text);
drop function if exists public.reverse_invoice_payment(uuid, bigint, text, text);
drop function if exists public.record_invoice_payment(uuid, integer, text, timestamptz, text, text, text, text, boolean, text);
drop function if exists public.issue_invoice(uuid, integer, text);
drop function if exists public.save_invoice(uuid, integer, jsonb, jsonb, jsonb, text);
drop function if exists public.invoice_document(uuid);
drop function if exists public.invoice_paid_cents(uuid);

drop table if exists public.invoice_emails;
drop table if exists public.invoice_events;
drop table if exists public.invoice_schedule;
drop table if exists public.invoice_items;
drop table if exists public.invoices;
drop table if exists public.invoice_settings;
drop function if exists public.invoices_block_issued_delete();
drop sequence if exists public.invoice_number_seq;
