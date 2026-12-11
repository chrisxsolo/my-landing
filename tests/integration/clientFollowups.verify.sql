-- Execute the whole file as one batch after the client_followups migration.
-- Synthetic UUIDs only. No document/client records, transport calls, or email.
-- All policy/claim changes are rolled back, including when an assertion fails.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
declare table_name text;
begin
  foreach table_name in array array['client_followup_policies','client_followup_runs'] loop
    if not exists (select 1 from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname=table_name and c.relrowsecurity) then
      raise exception 'RLS must be enabled on %',table_name;
    end if;
    if has_table_privilege('anon','public.'||table_name,'SELECT')
      or has_table_privilege('authenticated','public.'||table_name,'SELECT') then
      raise exception 'Client roles must not read %',table_name;
    end if;
  end loop;
  if has_function_privilege('anon','public.claim_client_followup(text,uuid,timestamptz,timestamptz,timestamptz)','EXECUTE')
    or has_function_privilege('authenticated','public.claim_client_followup(text,uuid,timestamptz,timestamptz,timestamptz)','EXECUTE')
    or has_function_privilege('anon','public.configure_client_followup(text,boolean,integer,integer,integer)','EXECUTE')
    or has_function_privilege('authenticated','public.configure_client_followup(text,boolean,integer,integer,integer)','EXECUTE') then
    raise exception 'Client roles must not execute follow-up RPCs';
  end if;
end $$;

-- Exercise the actual API role; security-invoker RPCs must work with its grants.
set local role service_role;
do $$
declare
  p public.client_followup_policies;
  synthetic_entity uuid := gen_random_uuid();
  limit_entity uuid := gen_random_uuid();
  cutoff_entity uuid := gen_random_uuid();
  first_claim uuid;
  second_claim uuid;
  attempted uuid;
  started timestamptz;
  previous_cutoff timestamptz;
begin
  perform public.configure_client_followup('invoice_due',false,3,1,2);
  select * into strict p from public.client_followup_policies where kind='invoice_due';
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,clock_timestamp(),clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Disabled policy accepted a claim'; end if;

  perform public.configure_client_followup('invoice_due',true,3,1,2);
  select * into strict p from public.client_followup_policies where kind='invoice_due';
  if not p.enabled or p.enabled_at is null then raise exception 'Activation did not persist enrollment cutoff'; end if;
  started := clock_timestamp();
  previous_cutoff := p.enabled_at;

  attempted := public.claim_client_followup('invoice_due',cutoff_entity,p.enabled_at-interval '1 second',clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Historical document crossed enrollment cutoff'; end if;
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()+interval '1 day',p.updated_at);
  if attempted is not null then raise exception 'Future scheduled time accepted a claim'; end if;
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()-interval '1 second',p.updated_at-interval '1 second');
  if attempted is not null then raise exception 'Stale policy version accepted a claim'; end if;

  first_claim := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if first_claim is null then raise exception 'Eligible current document was refused'; end if;
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Duplicate in-progress claim was accepted'; end if;
  if (select count(*) from public.client_followup_runs where kind='invoice_due' and entity_id=synthetic_entity)<>1 then
    raise exception 'Duplicate claim changed the run count';
  end if;

  -- A stale incomplete send must remain held even after its cooldown passes.
  update public.client_followup_runs set claimed_at=clock_timestamp()-interval '30 days' where id=first_claim;
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Old incomplete claim was automatically retried'; end if;
  update public.client_followup_runs set status='uncertain',finished_at=clock_timestamp()-interval '29 days',outcome='Synthetic uncertain outcome' where id=first_claim;
  attempted := public.claim_client_followup('invoice_due',synthetic_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Uncertain delivery was automatically retried'; end if;

  first_claim := public.claim_client_followup('invoice_due',limit_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if first_claim is null then raise exception 'First reminder-limit fixture claim was refused'; end if;
  update public.client_followup_runs set status='sent',finished_at=clock_timestamp() where id=first_claim;
  attempted := public.claim_client_followup('invoice_due',limit_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Reminder cooldown was ignored'; end if;
  update public.client_followup_runs set finished_at=clock_timestamp()-interval '2 days' where id=first_claim;
  second_claim := public.claim_client_followup('invoice_due',limit_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if second_claim is null then raise exception 'Second eligible reminder was refused after cooldown'; end if;
  update public.client_followup_runs set status='sent',finished_at=clock_timestamp()-interval '2 days' where id=second_claim;
  attempted := public.claim_client_followup('invoice_due',limit_entity,started,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Configured lifetime reminder limit was exceeded'; end if;

  perform public.configure_client_followup('invoice_due',false,3,1,2);
  perform public.configure_client_followup('invoice_due',true,3,1,2);
  select * into strict p from public.client_followup_policies where kind='invoice_due';
  if p.enabled_at<=previous_cutoff then raise exception 'Resume did not reset enrollment cutoff'; end if;
  attempted := public.claim_client_followup('invoice_due',cutoff_entity,previous_cutoff,clock_timestamp()-interval '1 second',p.updated_at);
  if attempted is not null then raise exception 'Resume enrolled a historical item'; end if;
end $$;
rollback;
select 'PASS: follow-up grants, RLS, disabled policy, cutoff, due time, version, duplicate hold, uncertain hold, cooldown, limit, and resume; all fixtures rolled back' as verification;
