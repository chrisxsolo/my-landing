begin;
alter table public.invoice_payment_reports add column notification_snapshot jsonb;
comment on column public.invoice_payment_reports.notification_snapshot is
  'Frozen notification provider payload and first attempt timestamp; never contains provider credentials.';
notify pgrst, 'reload schema';
commit;
