-- Read-only checks for 20261209000002_native_contracts.sql.
-- Every row should read ok = true.

select 'settings row exists with automatic emails off' as check,
       (select count(*) = 1 and bool_and(not confirmation_emails_enabled and not reminders_enabled) from public.contract_settings) as ok
union all
select 'no photographer details are seeded',
       (select bool_and(photographer_name = '' and photographer_email = '') from public.contract_settings)
union all
select 'one signature per party per contract',
       exists (select 1 from pg_constraint where conname = 'contract_signatures_one_per_party')
union all
select 'an issued contract always has its frozen text and hash',
       exists (select 1 from pg_constraint where conname = 'contracts_issued_has_document')
union all
select 'a signed contract cannot be deleted',
       exists (select 1 from pg_constraint where conrelid = 'public.contract_signatures'::regclass and contype = 'f' and confdeltype = 'r')
union all
select 'issued terms are guarded by a trigger',
       exists (select 1 from pg_trigger where tgname = 'contracts_guard' and tgrelid = 'public.contracts'::regclass)
union all
select 'template edits keep the earlier wording',
       exists (select 1 from pg_trigger where tgname = 'contract_templates_keep_version')
union all
select 'email sends are unique per idempotency key',
       exists (select 1 from pg_constraint where conname = 'contract_emails_idempotency_key')
union all
select 'row level security is forced on all eight tables',
       (select count(*) = 8 from pg_class
         where relnamespace = 'public'::regnamespace and relrowsecurity and relforcerowsecurity
           and relname in ('contract_settings', 'contract_templates', 'contract_template_versions', 'contracts',
                           'contract_verifications', 'contract_signatures', 'contract_events', 'contract_emails'))
union all
select 'anon and authenticated hold no table privileges',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public' and table_name like 'contract%' and grantee in ('anon', 'authenticated'))
union all
select 'signatures cannot be edited or removed by the app',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public' and table_name = 'contract_signatures' and grantee = 'service_role'
                      and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE'))
union all
select 'the history cannot be edited or removed by the app',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public' and table_name = 'contract_events' and grantee = 'service_role'
                      and privilege_type in ('UPDATE', 'DELETE', 'TRUNCATE'))
union all
select 'the completed-PDF bucket is private',
       (select count(*) = 1 and bool_and(not public) from storage.buckets where id = 'contracts')
union all
select 'contract functions are not callable by anon',
       not exists (select 1 from information_schema.routine_privileges
                    where routine_schema = 'public' and routine_name like '%contract%' and grantee in ('anon', 'authenticated', 'PUBLIC'));
