begin;
alter table public.client_galleries add column purging_at timestamptz;
create function public.gallery_schedule_purge(p_gallery uuid,p_days integer default 30) returns uuid language plpgsql set search_path=public as $$
declare g client_galleries; job uuid;
begin
  if p_days<1 or p_days>365 then raise exception 'Invalid retention'; end if;
  select * into g from client_galleries where id=p_gallery for update;
  if not found or g.status<>'deleted' or g.deleted_at is null or g.deleted_at>now()-make_interval(days=>p_days) then raise exception 'Recovery period has not ended'; end if;
  select id into job from gallery_jobs where gallery_id=p_gallery and kind='purge' and status in ('queued','running');
  if found then return job; end if;
  update client_galleries set purging_at=coalesce(purging_at,now()) where id=p_gallery;
  insert into gallery_jobs(gallery_id,kind) values(p_gallery,'purge') returning id into job;
  insert into gallery_activity(gallery_id,event) values(p_gallery,'permanent_deletion_requested');
  return job;
end $$;
create function public.gallery_block_purge_restore() returns trigger language plpgsql set search_path=public as $$
begin
  if old.purging_at is not null and new.status<>'deleted' then raise exception 'Permanent deletion has already started; restoration is unavailable'; end if;
  return new;
end $$;
create trigger gallery_purge_restore before update on public.client_galleries for each row execute function public.gallery_block_purge_restore();
revoke all on function public.gallery_schedule_purge(uuid,integer),public.gallery_block_purge_restore() from public,anon,authenticated;
grant execute on function public.gallery_schedule_purge(uuid,integer),public.gallery_block_purge_restore() to service_role;
notify pgrst, 'reload schema';
commit;
