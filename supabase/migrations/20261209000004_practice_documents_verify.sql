-- Read-only checks for 20261209000004_practice_documents.sql.
-- Every row should read ok = true.

select 'invoices carry a practice flag that defaults to false' as check,
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'invoices' and column_name = 'is_practice'
                  and is_nullable = 'NO' and column_default = 'false') as ok
union all
select 'contracts carry a practice flag that defaults to false',
       exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'contracts' and column_name = 'is_practice'
                  and is_nullable = 'NO' and column_default = 'false')
union all
select 'no real invoice was turned into a practice one',
       (select count(*) = 0 from public.invoices where is_practice and invoice_number < 900001)
union all
select 'no real contract was turned into a practice one',
       (select count(*) = 0 from public.contracts where is_practice and contract_number < 900001)
union all
select 'practice numbers have their own range',
       (select count(*) = 2 from pg_constraint where conname in ('invoices_practice_number_range', 'contracts_practice_number_range'))
union all
select 'the practice flag is locked on invoices',
       exists (select 1 from pg_trigger where tgname = 'invoices_practice_guard' and tgrelid = 'public.invoices'::regclass and not tgisinternal)
union all
select 'the practice flag is locked on contracts',
       exists (select 1 from pg_trigger where tgname = 'contracts_practice_guard' and tgrelid = 'public.contracts'::regclass and not tgisinternal)
union all
select 'the ledger refuses practice invoices',
       exists (select 1 from pg_trigger where tgname = 'payments_refuse_practice_invoice' and tgrelid = 'public.payments'::regclass and not tgisinternal)
union all
select 'the ledger holds no practice money',
       (select count(*) = 0 from public.payments p join public.invoices i on i.id = p.invoice_id where i.is_practice)
union all
select 'practice invoices take no client payment reports',
       exists (select 1 from pg_trigger where tgname = 'invoice_payment_reports_refuse_practice' and not tgisinternal)
union all
select 'practice payments only attach to practice invoices',
       exists (select 1 from pg_trigger where tgname = 'invoice_practice_payments_guard' and not tgisinternal)
union all
select 'no practice document is linked to a booking',
       (select count(*) = 0 from public.invoices where is_practice and (inquiry_id is not null or client_session_id is not null))
       and (select count(*) = 0 from public.contracts where is_practice and inquiry_id is not null)
union all
select 'practice payments are locked down (RLS forced)',
       (select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.invoice_practice_payments'::regclass)
union all
select 'anon and authenticated have no grant on practice payments',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public' and table_name = 'invoice_practice_payments' and grantee in ('anon', 'authenticated'))
union all
select 'the server can write practice payments but not delete them',
       has_table_privilege('service_role', 'public.invoice_practice_payments', 'insert')
       and not has_table_privilege('service_role', 'public.invoice_practice_payments', 'delete')
union all
select 'practice mail is held to the connected Gmail address',
       (select count(*) = 3 from pg_trigger t join pg_proc p on p.oid = t.tgfoid
         where p.proname = 'practice_mail_recipient_guard' and not t.tgisinternal
           and t.tgrelid in ('public.invoice_emails'::regclass, 'public.contract_emails'::regclass, 'public.contract_verifications'::regclass))
union all
select 'no practice email was ever recorded for another address',
       not exists (select 1 from public.invoice_emails e join public.invoices i on i.id = e.invoice_id
                    where i.is_practice and lower(btrim(e.to_email)) is distinct from (select lower(btrim(g.email)) from public.gmail_credentials g where g.id = 1))
union all
select 'anon cannot create a practice invoice',
       not has_function_privilege('anon', 'public.create_practice_invoice(jsonb, jsonb, jsonb, text)', 'execute')
union all
select 'anon cannot record a practice payment',
       not has_function_privilege('anon', 'public.record_practice_invoice_payment(uuid, integer, text, timestamptz, text, text, text, boolean, text)', 'execute')
union all
select 'the server can create practice documents',
       has_function_privilege('service_role', 'public.create_practice_invoice(jsonb, jsonb, jsonb, text)', 'execute')
       and has_function_privilege('service_role', 'public.create_practice_contract(jsonb, uuid, text)', 'execute');
