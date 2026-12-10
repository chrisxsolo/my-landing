-- Read-only checks for 20261209000001_native_invoices.sql.
-- Every row should read ok = true.

select 'settings row exists with reminders off' as check,
       (select count(*) = 1 and bool_and(reminders_enabled = false) from public.invoice_settings) as ok
union all
select 'no payment details are seeded',
       (select bool_and(zelle_recipient = '' and venmo_username = '' and venmo_link = '') from public.invoice_settings)
union all
select 'invoice totals reconcile by constraint',
       exists (select 1 from pg_constraint where conname = 'invoices_total_reconciles')
union all
select 'invoice numbers are unique',
       exists (select 1 from pg_constraint where conname = 'invoices_number_unique')
union all
select 'email sends are unique per idempotency key',
       exists (select 1 from pg_constraint where conname = 'invoice_emails_idempotency_key')
union all
select 'payments carry an invoice link that blocks deleting the invoice',
       exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                where c.conrelid = 'public.payments'::regclass and c.contype = 'f' and a.attname = 'invoice_id' and c.confdeltype = 'r')
union all
select 'deleting a client never deletes an invoice',
       (select count(*) = 2 from pg_constraint
         where conrelid = 'public.invoices'::regclass and contype = 'f' and confdeltype = 'n')
union all
select 'RLS forced on all six tables',
       (select count(*) = 6 from pg_class
         where relnamespace = 'public'::regnamespace
           and relname in ('invoice_settings', 'invoices', 'invoice_items', 'invoice_schedule', 'invoice_events', 'invoice_emails')
           and relrowsecurity and relforcerowsecurity)
union all
select 'anon and authenticated have no table grants',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public'
                      and table_name in ('invoice_settings', 'invoices', 'invoice_items', 'invoice_schedule', 'invoice_events', 'invoice_emails')
                      and grantee in ('anon', 'authenticated'))
union all
select 'service_role can write invoices',
       has_table_privilege('service_role', 'public.invoices', 'insert, update, select, delete')
union all
select 'the history is append-only for service_role',
       has_table_privilege('service_role', 'public.invoice_events', 'insert, select')
       and not has_table_privilege('service_role', 'public.invoice_events', 'update')
       and not has_table_privilege('service_role', 'public.invoice_events', 'delete')
union all
select 'anon cannot call the payment function',
       not has_function_privilege('anon', 'public.record_invoice_payment(uuid, integer, text, timestamptz, text, text, text, text, boolean, text)', 'execute')
union all
select 'issued invoices are protected from deletion',
       exists (select 1 from pg_trigger where tgname = 'invoices_block_issued_delete' and not tgisinternal)
union all
select 'ledger triggers are installed',
       (select count(*) = 2 from pg_trigger
         where tgrelid = 'public.payments'::regclass and not tgisinternal
           and tgname in ('payments_attach_open_invoice', 'payments_log_invoice_event'));
