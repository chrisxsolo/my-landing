-- Roll back application callers first. Retain immutable signatures and the
-- notification queue for audit/recovery; only disable the new entry points.
select cron.unschedule(jobid) from cron.job where jobname='contract-signature-notification-tick';
drop function if exists public.tick_contract_signature_notifications();
drop function if exists public.sign_contract_by_link(uuid,integer,jsonb);
