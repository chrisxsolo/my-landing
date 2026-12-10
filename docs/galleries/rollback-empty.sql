-- EMPTY DEVELOPMENT INSTALLATIONS ONLY. Preserve populated production data.
begin;
do $$ declare t text; populated boolean; begin
  foreach t in array array['client_galleries','gallery_photos','gallery_sets','gallery_photo_sets','gallery_jobs','gallery_access_sessions','gallery_activity','gallery_rate_limits','gallery_presets','gallery_delivery_drafts','gallery_storage_settings','gallery_storage_snapshots','gallery_favorite_lists','gallery_favorite_items','gallery_browser_cleanup'] loop
    execute format('select exists(select 1 from public.%I)',t) into populated;
    if populated then raise exception 'Gallery data exists in %. Roll back app code instead.',t; end if;
  end loop;
end $$;
drop trigger gallery_retain_browser_attempt on public.gallery_photos;
drop trigger gallery_retain_purged_prefix on public.client_galleries;
drop function public.gallery_retain_browser_attempt(),public.gallery_retain_purged_prefix(),public.gallery_retire_expired_browser_attempts();
drop table public.gallery_browser_cleanup;
drop function public.gallery_accept_browser_upload(uuid,uuid),public.gallery_begin_browser_processing(uuid,uuid,integer,jsonb),public.gallery_finish_browser_processing(uuid,uuid,uuid,integer),public.gallery_cancel_browser_processing(uuid,uuid,uuid),public.gallery_begin_browser_purge(uuid,integer),public.gallery_finish_browser_purge(uuid);
drop function public.gallery_favorite_admin(uuid,uuid,jsonb),public.gallery_favorite_set(uuid,uuid,text),public.gallery_favorite_change(uuid,uuid,text,jsonb),public.gallery_favorite_edit(uuid,uuid,jsonb,jsonb),public.gallery_favorite_validate(uuid,uuid,jsonb,boolean),public.gallery_favorite_create(uuid,text,text,text),public.gallery_proofing_policy(uuid,boolean);
drop function public.gallery_storage_report(boolean),public.gallery_activity_summary(uuid),public.gallery_save_preset(uuid,text,jsonb,boolean);
drop table public.gallery_favorite_items,public.gallery_favorite_lists,public.gallery_delivery_drafts,public.gallery_presets,public.gallery_storage_settings,public.gallery_storage_snapshots;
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
