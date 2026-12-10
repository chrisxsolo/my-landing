-- EMPTY DEVELOPMENT INSTALLATIONS ONLY. Preserve populated production data.
begin;
do $$ begin
  if exists(select 1 from public.client_galleries) or exists(select 1 from public.gallery_activity) then
    raise exception 'Gallery data exists. Stop the worker and roll back app code instead.';
  end if;
end $$;
drop function public.gallery_schedule_purge(uuid,integer);
drop function public.gallery_dashboard(boolean);
drop function public.gallery_organize(uuid,text,uuid[],uuid);
drop function public.gallery_queue_processing(uuid,uuid);
drop function public.gallery_finish_job(uuid,uuid,text,jsonb,text);
drop function public.gallery_job_progress(uuid,uuid,integer);
drop function public.gallery_heartbeat_job(uuid,uuid);
drop function public.gallery_claim_job(text);
drop function public.gallery_rate_limit(text,integer,integer);
drop table public.gallery_photo_sets, public.gallery_sets, public.gallery_jobs, public.gallery_access_sessions, public.gallery_activity, public.gallery_rate_limits;
alter table public.client_galleries drop constraint gallery_cover_member_fk;
drop table public.gallery_photos, public.client_galleries;
drop function public.gallery_block_purge_restore(),public.gallery_content_changed(),public.gallery_changed();
notify pgrst,'reload schema';
commit;
