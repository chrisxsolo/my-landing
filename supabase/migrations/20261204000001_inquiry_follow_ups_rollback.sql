-- Rollback for 20261204000001_inquiry_follow_ups.sql.
-- Gmail drafts already created are left alone: they live in Gmail, not here.

select cron.unschedule('inquiry-follow-up-tick')
where exists (select 1 from cron.job where jobname = 'inquiry-follow-up-tick');

drop function if exists public.tick_inquiry_follow_up_worker();

alter table public.ai_email_usage
  drop constraint if exists ai_email_usage_operation_check;
alter table public.ai_email_usage
  add constraint ai_email_usage_operation_check
  check (operation in ('generate', 'refine', 'polish', 'shorten', 'naturalize', 'learn'))
  not valid;

drop table if exists public.inquiry_follow_ups;
drop table if exists public.inquiry_follow_up_settings;
