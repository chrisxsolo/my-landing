-- Read-only assertions for the disposable database and the pre-activation review.
do $$
declare
  relation regclass;
  routine regprocedure;
  caller text;
begin
  foreach relation in array array['public.crm_controls'::regclass,'public.crm_jobs'::regclass,'public.crm_events'::regclass] loop
    if not (select relrowsecurity and relforcerowsecurity from pg_class where oid=relation)
      or not has_table_privilege('service_role',relation,'SELECT')
      or has_table_privilege('service_role',relation,'DELETE,TRUNCATE') then
      raise exception 'Unexpected table policy for %',relation;
    end if;
    foreach caller in array array['anon','authenticated'] loop
      if has_table_privilege(caller,relation,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
         or has_any_column_privilege(caller,relation,'SELECT,INSERT,UPDATE,REFERENCES') then
        raise exception 'Unexpected grant on % to %',relation,caller;
      end if;
    end loop;
  end loop;
  foreach routine in array array[
    'public.crm_input(public.inquiries)'::regprocedure,
    'public.crm_handoff(uuid,uuid,bigint,jsonb,jsonb,text[],text)'::regprocedure,
    'public.crm_claim(text,uuid)'::regprocedure,
    'public.crm_finish(uuid,uuid,jsonb)'::regprocedure,
    'public.crm_control(jsonb)'::regprocedure,
    'public.crm_reserve(uuid,uuid,numeric,text,numeric)'::regprocedure,
    'public.crm_settle(uuid,numeric,jsonb)'::regprocedure,
    'public.crm_summary(text)'::regprocedure,
    'crm_internal.crm_record(public.crm_jobs,public.inquiries,public.booking_approvals,jsonb)'::regprocedure
  ] loop
    if has_function_privilege('anon',routine,'EXECUTE') or has_function_privilege('authenticated',routine,'EXECUTE')
      or not has_function_privilege('service_role',routine,'EXECUTE')
      or (select prosecdef from pg_proc where oid=routine) then
      raise exception 'Unexpected access to %',routine;
    end if;
  end loop;
  if (select count(*) from public.crm_controls)<>1
    or has_schema_privilege('anon','crm_internal','USAGE')
    or has_schema_privilege('authenticated','crm_internal','USAGE')
    or not exists(select 1 from pg_trigger where tgrelid='public.inbox_accounts'::regclass and tgname='crm_retire' and tgenabled='O')
    or not exists(select 1 from pg_trigger where tgrelid='public.crm_jobs'::regclass and tgname='crm_log' and tgenabled='O')
    then raise exception 'CRM controls, private schema or triggers require review'; end if;
end $$;
