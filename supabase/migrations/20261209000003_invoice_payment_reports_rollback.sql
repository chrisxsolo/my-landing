-- Rollback for 20261209000003_invoice_payment_reports.sql.
--
-- Turns client payment reporting OFF and stops notice retries. It keeps every
-- saved report and every line of invoice history, and it does not touch the
-- payments ledger: reports were never money, so there is nothing to reverse.
-- Verified payments stay exactly as recorded.
--
-- To switch reporting off without running this, set INVOICE_PAYMENT_REPORTS=off
-- in the site's environment: the client page then shows payment instructions
-- only, as it did before, and the report route refuses.
--
-- Do NOT run 20261209000001_native_invoices_rollback.sql to undo this feature:
-- it removes invoicing itself. That script now refuses to start while this
-- table exists.

select cron.unschedule('invoice-payment-report-tick')
where exists (select 1 from cron.job where jobname = 'invoice-payment-report-tick');

drop function if exists public.tick_invoice_payment_report_worker();

-- With no function to call, nothing can file a report or send a notice.
drop function if exists public.submit_invoice_payment_report(uuid, integer, uuid, text, integer, text, text, boolean, integer, integer);
drop function if exists public.claim_invoice_payment_report_notifications(uuid, integer, integer, integer, boolean);
drop function if exists public.complete_invoice_payment_report_notification(uuid, integer, boolean, text, text, integer, integer);

-- Kept on purpose:
--   * public.invoice_payment_reports (the reports and their review state)
--   * public.resolve_invoice_payment_report (so reports already filed can still be verified or dismissed)
--   * the 'payment_report*' rows in public.invoice_events
-- Re-applying the migration restores everything above without losing a row.
