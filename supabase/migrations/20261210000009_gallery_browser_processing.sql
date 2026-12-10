begin;
alter table public.gallery_photos add column browser_attempt jsonb;

create function public.gallery_accept_browser_upload(p_gallery uuid,p_photo uuid) returns boolean language plpgsql set search_path=public as $$
declare p gallery_photos;
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' and purging_at is null for update;
  if not found then return false; end if;
  select * into p from gallery_photos where id=p_photo and gallery_id=p_gallery for update;
  if not found then return false; end if;
  if p.status='ready' then return true; end if;
  update gallery_photos set status='processing',error=null,upload_id=null,uploaded_at=coalesce(uploaded_at,now()) where id=p_photo;
  update gallery_jobs set status='failed',error='Continue processing in the browser',lease_token=null,lease_until=null
    where photo_id=p_photo and kind='process' and status in ('queued','running');
  return true;
end $$;

create function public.gallery_begin_browser_processing(p_gallery uuid,p_photo uuid,p_version integer,p_attempt jsonb) returns jsonb language plpgsql set search_path=public as $$
declare p gallery_photos; a jsonb;
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' and purging_at is null for update;
  if not found then return null; end if;
  select * into p from gallery_photos where id=p_photo and gallery_id=p_gallery for update;
  if not found or p.version<>p_version or p.status not in ('processing','failed') or p.uploaded_at is null then return null; end if;
  if p.status='processing' and p.browser_attempt is not null and (p.browser_attempt->>'expires_at')::timestamptz>now() then
    if (p.browser_attempt->>'width')::integer=(p_attempt->>'width')::integer
      and (p.browser_attempt->>'height')::integer=(p_attempt->>'height')::integer
      and p.browser_attempt->'capture_date'=p_attempt->'capture_date'
      and (select jsonb_object_agg(key,value-'key') from jsonb_each(p.browser_attempt->'derivatives'))
        =(select jsonb_object_agg(key,value-'key') from jsonb_each(p_attempt->'derivatives')) then return p.browser_attempt; end if;
    return null;
  end if;
  if not (p_attempt->'derivatives' ?& array['fullscreen','preview','thumbnail','web']) then raise exception 'Incomplete manifest'; end if;
  a=p_attempt||jsonb_build_object('version',p.version,'expires_at',now()+interval '15 minutes');
  update gallery_photos set status='processing',error=null,browser_attempt=a where id=p_photo;
  update gallery_jobs set status='failed',error='Continue processing in the browser',lease_token=null,lease_until=null
    where photo_id=p_photo and kind='process' and status in ('queued','running');
  return a;
end $$;

create function public.gallery_finish_browser_processing(p_gallery uuid,p_photo uuid,p_attempt uuid,p_version integer) returns boolean language plpgsql set search_path=public as $$
declare p gallery_photos; a jsonb;
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' and purging_at is null for update;
  if not found then return false; end if;
  select * into p from gallery_photos where id=p_photo and gallery_id=p_gallery for update;
  if not found or p.version<>p_version or p.browser_attempt is null or (p.browser_attempt->>'id')::uuid<>p_attempt then return false; end if;
  if p.status='ready' then return true; end if;
  a=p.browser_attempt;
  if p.status<>'processing' or (a->>'expires_at')::timestamptz<=now() then return false; end if;
  update gallery_photos set status='ready',width=(a->>'width')::integer,height=(a->>'height')::integer,
    capture_date=(a->>'capture_date')::timestamptz,derivatives=a->'derivatives',error=null where id=p_photo;
  return true;
end $$;

create function public.gallery_cancel_browser_processing(p_gallery uuid,p_photo uuid,p_attempt uuid) returns boolean language plpgsql set search_path=public as $$
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' and purging_at is null for update;
  if not found then return false; end if;
  update gallery_photos set status='failed',browser_attempt=null,error='Processing canceled. Select the original file to resume.'
    where id=p_photo and gallery_id=p_gallery and status='processing' and (browser_attempt->>'id')::uuid=p_attempt;
  return found;
end $$;

create function public.gallery_begin_browser_purge(p_gallery uuid,p_days integer default 30) returns uuid language plpgsql set search_path=public as $$
declare g client_galleries; job uuid;
begin
  if p_days<1 or p_days>365 then raise exception 'Invalid retention'; end if;
  select * into g from client_galleries where id=p_gallery for update;
  if not found or g.status<>'deleted' or g.deleted_at is null or g.deleted_at>now()-make_interval(days=>p_days) then raise exception 'Recovery period has not ended'; end if;
  update client_galleries set purging_at=coalesce(purging_at,now()) where id=p_gallery;
  select id into job from gallery_jobs where gallery_id=p_gallery and kind='purge' and payload->>'mode'='browser' limit 1;
  if not found then
    insert into gallery_jobs(gallery_id,kind,status,payload) values(p_gallery,'purge','running','{"mode":"browser"}') returning id into job;
    insert into gallery_activity(gallery_id,event) values(p_gallery,'permanent_deletion_requested');
  end if;
  update gallery_jobs set status='failed',error='Continue permanent deletion from the admin gallery',lease_token=null,lease_until=null
    where gallery_id=p_gallery and id<>job and status in ('queued','running');
  return job;
end $$;
create function public.gallery_finish_browser_purge(p_gallery uuid) returns boolean language plpgsql set search_path=public as $$
declare g client_galleries;
begin
  select * into g from client_galleries where id=p_gallery for update;
  if not found or g.status<>'deleted' or g.purging_at is null or g.purging_at>now()-interval '15 minutes' then return false; end if;
  insert into gallery_activity(gallery_id,event,details) values(null,'permanently_deleted',jsonb_build_object('gallery_id',g.id,'title',g.title,'practice',g.is_practice));
  delete from client_galleries where id=p_gallery;
  return true;
end $$;
revoke all on function public.gallery_accept_browser_upload(uuid,uuid),public.gallery_begin_browser_processing(uuid,uuid,integer,jsonb),
 public.gallery_finish_browser_processing(uuid,uuid,uuid,integer),public.gallery_cancel_browser_processing(uuid,uuid,uuid),
 public.gallery_begin_browser_purge(uuid,integer),public.gallery_finish_browser_purge(uuid) from public,anon,authenticated;
grant execute on function public.gallery_accept_browser_upload(uuid,uuid),public.gallery_begin_browser_processing(uuid,uuid,integer,jsonb),
 public.gallery_finish_browser_processing(uuid,uuid,uuid,integer),public.gallery_cancel_browser_processing(uuid,uuid,uuid),
 public.gallery_begin_browser_purge(uuid,integer),public.gallery_finish_browser_purge(uuid) to service_role;
notify pgrst, 'reload schema';
commit;
