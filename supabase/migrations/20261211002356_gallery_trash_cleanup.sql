begin;
create function public.gallery_trash_and_purge(p_gallery uuid,p_title text)
returns uuid language plpgsql security invoker set search_path=public as $$
declare g public.client_galleries; job uuid;
begin
  select * into g from public.client_galleries where id=p_gallery for update;
  if not found then raise exception 'Gallery not found'; end if;
  if p_title is distinct from g.title then raise exception 'Type the gallery title to confirm deletion'; end if;
  update public.client_galleries set status='deleted',deleted_at=coalesce(deleted_at,now()),purging_at=coalesce(purging_at,now()) where id=p_gallery;
  select id into job from public.gallery_jobs where gallery_id=p_gallery and kind='purge' and payload->>'mode'='browser' limit 1;
  if not found then
    insert into public.gallery_jobs(gallery_id,kind,status,payload) values(p_gallery,'purge','running','{"mode":"browser"}') returning id into job;
    insert into public.gallery_activity(gallery_id,event) values(p_gallery,'trash_cleanup_requested');
  end if;
  update public.gallery_jobs set status='failed',error='Gallery moved to trash',lease_token=null,lease_until=null
    where gallery_id=p_gallery and id<>job and status in ('queued','running');
  return job;
end $$;
revoke all on function public.gallery_trash_and_purge(uuid,text) from public,anon,authenticated;
grant execute on function public.gallery_trash_and_purge(uuid,text) to service_role;
notify pgrst,'reload schema';
commit;
