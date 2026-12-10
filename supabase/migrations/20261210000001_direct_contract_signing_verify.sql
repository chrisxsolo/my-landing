-- Read-only deployment checks; no contracts are signed by this script.
select 'private link RPC installed' as check_name, to_regprocedure('public.sign_contract_by_link(uuid,integer,jsonb)') is not null as ok
union all select 'anonymous cannot sign', not has_function_privilege('anon','public.sign_contract_by_link(uuid,integer,jsonb)','execute')
union all select 'authenticated cannot sign', not has_function_privilege('authenticated','public.sign_contract_by_link(uuid,integer,jsonb)','execute')
union all select 'service can sign', has_function_privilege('service_role','public.sign_contract_by_link(uuid,integer,jsonb)','execute')
union all select 'notification queue private', not has_table_privilege('anon','public.contract_signature_notifications','select')
union all select 'retry schedule enabled', exists(select 1 from cron.job where jobname='contract-signature-notification-tick' and active);
