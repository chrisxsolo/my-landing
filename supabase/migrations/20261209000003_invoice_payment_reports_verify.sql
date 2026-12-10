-- Read-only checks for 20261209000003_invoice_payment_reports.sql.
-- Every row should read ok = true.

select 'reports table exists with RLS forced' as check,
       (select count(*) = 1 from pg_class
         where relnamespace = 'public'::regnamespace and relname = 'invoice_payment_reports'
           and relrowsecurity and relforcerowsecurity) as ok
union all
select 'no RLS policy opens the table',
       not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'invoice_payment_reports')
union all
select 'anon and authenticated have no table grants',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public' and table_name = 'invoice_payment_reports'
                      and grantee in ('anon', 'authenticated'))
union all
select 'service_role can add and update reports but not delete them',
       has_table_privilege('service_role', 'public.invoice_payment_reports', 'select, insert, update')
       and not has_table_privilege('service_role', 'public.invoice_payment_reports', 'delete')
       and not has_table_privilege('service_role', 'public.invoice_payment_reports', 'truncate')
union all
select 'one report per invoice and idempotency key',
       exists (select 1 from pg_constraint where conname = 'invoice_payment_reports_idempotency')
union all
select 'one ledger payment verifies at most one report',
       exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'invoice_payment_reports_payment_once')
union all
select 'report status is its own vocabulary',
       exists (select 1 from pg_constraint
                where conrelid = 'public.invoice_payment_reports'::regclass and contype = 'c'
                  and pg_get_constraintdef(oid) like '%pending%verified%dismissed%')
union all
select 'removing a ledger payment never removes a report',
       exists (select 1 from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
                where c.conrelid = 'public.invoice_payment_reports'::regclass and c.contype = 'f'
                  and a.attname = 'payment_id' and c.confdeltype = 'n')
union all
select 'anon cannot file, resolve, claim or settle',
       not has_function_privilege('anon', 'public.submit_invoice_payment_report(uuid, integer, uuid, text, integer, text, text, boolean, integer, integer)', 'execute')
       and not has_function_privilege('anon', 'public.resolve_invoice_payment_report(uuid, uuid, text, bigint, text, text)', 'execute')
       and not has_function_privilege('anon', 'public.claim_invoice_payment_report_notifications(uuid, integer, integer, integer, boolean)', 'execute')
       and not has_function_privilege('anon', 'public.complete_invoice_payment_report_notification(uuid, integer, boolean, text, text, integer, integer)', 'execute')
union all
select 'authenticated cannot file or resolve',
       not has_function_privilege('authenticated', 'public.submit_invoice_payment_report(uuid, integer, uuid, text, integer, text, text, boolean, integer, integer)', 'execute')
       and not has_function_privilege('authenticated', 'public.resolve_invoice_payment_report(uuid, uuid, text, bigint, text, text)', 'execute')
union all
select 'service_role can file and resolve',
       has_function_privilege('service_role', 'public.submit_invoice_payment_report(uuid, integer, uuid, text, integer, text, text, boolean, integer, integer)', 'execute')
       and has_function_privilege('service_role', 'public.resolve_invoice_payment_report(uuid, uuid, text, bigint, text, text)', 'execute')
union all
select 'the report functions never write the ledger',
       not exists (select 1 from pg_proc p
                    where p.pronamespace = 'public'::regnamespace
                      and p.proname in ('submit_invoice_payment_report', 'resolve_invoice_payment_report',
                                        'claim_invoice_payment_report_notifications', 'complete_invoice_payment_report_notification')
                      and p.prosrc ~* '(insert\s+into|update|delete\s+from)\s+public\.(payments|payments_staging|inquiries|client_sessions)\M')
union all
select 'the retry tick cannot be called by anon or authenticated',
       not has_function_privilege('anon', 'public.tick_invoice_payment_report_worker()', 'execute')
       and not has_function_privilege('authenticated', 'public.tick_invoice_payment_report_worker()', 'execute')
union all
select 'the retry tick is scheduled every two minutes',
       exists (select 1 from cron.job where jobname = 'invoice-payment-report-tick' and schedule = '*/2 * * * *');
