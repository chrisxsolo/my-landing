-- Read-only checks for 20261204000001_inquiry_follow_ups.sql.
-- Every row should read ok = true.

select 'settings row exists and is OFF' as check,
       (select count(*) = 1 and bool_and(enabled = false) from public.inquiry_follow_up_settings) as ok
union all
select 'one follow-up per inquiry',
       exists (select 1 from pg_constraint where conname = 'inquiry_follow_ups_one_per_inquiry')
union all
select 'idempotency key is unique',
       exists (select 1 from pg_constraint where conname = 'inquiry_follow_ups_idempotency_key')
union all
select 'RLS forced on both tables',
       (select count(*) = 2 from pg_class
         where relname in ('inquiry_follow_ups', 'inquiry_follow_up_settings')
           and relrowsecurity and relforcerowsecurity)
union all
select 'anon and authenticated have no table grants',
       not exists (select 1 from information_schema.role_table_grants
                    where table_schema = 'public'
                      and table_name in ('inquiry_follow_ups', 'inquiry_follow_up_settings')
                      and grantee in ('anon', 'authenticated'))
union all
select 'service_role can write',
       has_table_privilege('service_role', 'public.inquiry_follow_ups', 'insert, update, select')
union all
select 'usage ledger accepts follow_up',
       (select pg_get_constraintdef(oid) like '%follow_up%' from pg_constraint
         where conname = 'ai_email_usage_operation_check')
union all
select 'tick is scheduled every 15 minutes',
       exists (select 1 from cron.job where jobname = 'inquiry-follow-up-tick' and schedule = '*/15 * * * *');
