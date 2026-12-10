begin;
create function public.gallery_rate_limit(p_key text,p_limit integer default 10,p_seconds integer default 900)
returns boolean language plpgsql set search_path=public as $$
declare hits integer;
begin
  insert into gallery_rate_limits(key) values(p_key) on conflict(key) do update set
    attempts=case when gallery_rate_limits.window_start < now()-make_interval(secs=>p_seconds) then 1 else gallery_rate_limits.attempts+1 end,
    window_start=case when gallery_rate_limits.window_start < now()-make_interval(secs=>p_seconds) then now() else gallery_rate_limits.window_start end
    returning attempts into hits;
  return hits<=p_limit;
end $$;

create function public.gallery_claim_job(p_worker text) returns setof public.gallery_jobs language plpgsql set search_path=public as $$
declare chosen uuid;
begin
  with exhausted as (
    update gallery_jobs set status='failed',error='Worker lease expired after three attempts',lease_token=null,lease_until=null
      where status='running' and lease_until<now() and attempts>=3 returning photo_id,kind,error
  ) update gallery_photos p set status='failed',error=j.error from exhausted j
    where j.photo_id=p.id and j.kind='process' and p.status='processing';
  select j.id into chosen from gallery_jobs j join client_galleries g on g.id=j.gallery_id
    where (j.status='queued' or (j.status='running' and j.lease_until<now())) and j.attempts<3
      and (g.status<>'deleted' or j.kind='purge') order by j.created_at for update of j skip locked limit 1;
  return query update gallery_jobs set status='running',attempts=attempts+1,lease_token=gen_random_uuid(),
    lease_until=now()+interval '2 minutes',error=null where id=chosen returning *;
end $$;
create function public.gallery_heartbeat_job(p_id uuid,p_token uuid) returns boolean language plpgsql set search_path=public as $$
begin
  update gallery_jobs set lease_until=now()+interval '2 minutes' where id=p_id and lease_token=p_token and status='running' and lease_until>now();
  return found;
end $$;
create function public.gallery_job_progress(p_id uuid,p_token uuid,p_progress integer) returns boolean language plpgsql set search_path=public as $$
begin
  update gallery_jobs set progress=greatest(0,least(99,p_progress)) where id=p_id and lease_token=p_token and status='running' and lease_until>now();
  return found;
end $$;
create function public.gallery_finish_job(p_id uuid,p_token uuid,p_status text,p_result jsonb default '{}',p_error text default null)
returns boolean language plpgsql set search_path=public as $$
declare j gallery_jobs; g client_galleries; p jsonb; accepted boolean=true;
begin
  select * into j from gallery_jobs where id=p_id and lease_token=p_token and status='running' and lease_until>now() for update;
  if not found then return false; end if;
  select * into g from client_galleries where id=j.gallery_id for update;
  if p_status not in ('ready','failed','queued') then raise exception 'Invalid completion status'; end if;
  if p_status='ready' and j.kind='process' then
    if g.status='deleted' then return false; end if;
    p=p_result->'photo';
    if p is null or not (p->'derivatives' ?& array['fullscreen','preview','thumbnail','web']) then raise exception 'Incomplete derivatives'; end if;
    update gallery_photos set status='ready',width=(p->>'width')::integer,height=(p->>'height')::integer,
      derivatives=p->'derivatives',capture_date=(p->>'capture_date')::timestamptz,error=null
      where id=j.photo_id and gallery_id=j.gallery_id and status='processing' and checksum=p->>'checksum' and mime_type=p->>'mime_type';
    if not found then raise exception 'Photo changed during processing'; end if;
  end if;
  if p_status='ready' and j.kind='zip' then
    if g.revision<>(j.payload->>'revision')::integer or g.status='deleted'
      or (not coalesce((j.payload->>'admin')::boolean,false) and (
        g.status<>'published' or (g.expires_at is not null and g.expires_at<=now()) or not g.downloads_enabled or not g.gallery_downloads
        or g.access_version<>(j.payload->>'access_version')::integer
        or ((j.payload->>'resolution')='original' and not g.original_downloads)
        or ((j.payload->>'resolution')='web' and not g.web_downloads)))
      or (select count(*) from gallery_photos where gallery_id=j.gallery_id and status='ready' and not hidden
          and id in (select value::uuid from jsonb_array_elements_text(j.payload->'photo_ids'))) <> jsonb_array_length(j.payload->'photo_ids') then
      p_status='failed'; p_error='Gallery changed; request a new download'; p_result='{}'; accepted=false;
    end if;
  end if;
  if p_status='failed' and j.kind='process' then
    update gallery_photos set status='failed',error=left(p_error,500) where id=j.photo_id and status='processing';
  end if;
  if p_status='ready' and j.kind='purge' then
    if g.status<>'deleted' then return false; end if;
    insert into gallery_activity(gallery_id,event,details) values(null,'permanently_deleted',jsonb_build_object('gallery_id',g.id,'title',g.title,'practice',g.is_practice));
    delete from client_galleries where id=g.id;
    return true;
  end if;
  update gallery_jobs set status=p_status,result=p_result,error=left(p_error,500),progress=case when p_status='ready' then 100 else progress end,
    lease_token=null,lease_until=null,expires_at=case when j.kind='zip' and p_status='ready' then now()+interval '24 hours' else expires_at end where id=p_id;
  return accepted;
end $$;

create function public.gallery_queue_processing(p_gallery uuid,p_photo uuid) returns uuid language plpgsql set search_path=public as $$
declare photo gallery_photos; job_id uuid;
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' for update;
  if not found then raise exception 'Gallery unavailable'; end if;
  select * into photo from gallery_photos where id=p_photo and gallery_id=p_gallery for update;
  if not found then raise exception 'Photo unavailable'; end if;
  select id into job_id from gallery_jobs where photo_id=p_photo and kind='process' and status in ('queued','running');
  if found then return job_id; end if;
  if photo.status='ready' then return null; end if;
  update gallery_photos set status='processing',error=null,upload_id=null,uploaded_at=coalesce(uploaded_at,now()) where id=p_photo;
  insert into gallery_jobs(gallery_id,photo_id,kind) values(p_gallery,p_photo,'process') returning id into job_id;
  return job_id;
end $$;

create function public.gallery_organize(p_gallery uuid,p_action text,p_photos uuid[],p_set uuid default null) returns void language plpgsql set search_path=public as $$
declare n integer;
begin
  perform 1 from client_galleries where id=p_gallery and status<>'deleted' for update;
  if not found then raise exception 'Gallery unavailable'; end if;
  if cardinality(p_photos)>2000 or cardinality(p_photos)=0 then raise exception 'Invalid selection'; end if;
  select count(*) into n from gallery_photos where gallery_id=p_gallery and id=any(p_photos);
  if n<>(select count(distinct id) from unnest(p_photos) id) then raise exception 'Photo does not belong to gallery'; end if;
  if p_action in ('copy','move') then
    if p_action='move' and p_set is null then
      delete from gallery_photo_sets where gallery_id=p_gallery and photo_id=any(p_photos);
      return;
    end if;
    perform 1 from gallery_sets where id=p_set and gallery_id=p_gallery;
    if not found then raise exception 'Set does not belong to gallery'; end if;
    if p_action='move' then delete from gallery_photo_sets where gallery_id=p_gallery and photo_id=any(p_photos); end if;
    insert into gallery_photo_sets(gallery_id,set_id,photo_id) select p_gallery,p_set,id from unnest(p_photos) id on conflict do nothing;
  elsif p_action in ('hide','show') then update gallery_photos set hidden=(p_action='hide') where gallery_id=p_gallery and id=any(p_photos);
  elsif p_action='reorder' then
    update gallery_photos p set sort_order=x.ord from unnest(p_photos) with ordinality x(id,ord) where p.id=x.id and p.gallery_id=p_gallery;
  else raise exception 'Invalid organization action'; end if;
end $$;
revoke all on function public.gallery_rate_limit(text,integer,integer),public.gallery_claim_job(text),public.gallery_heartbeat_job(uuid,uuid),public.gallery_job_progress(uuid,uuid,integer),
  public.gallery_finish_job(uuid,uuid,text,jsonb,text),public.gallery_queue_processing(uuid,uuid),public.gallery_organize(uuid,text,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.gallery_rate_limit(text,integer,integer),public.gallery_claim_job(text),public.gallery_heartbeat_job(uuid,uuid),public.gallery_job_progress(uuid,uuid,integer),
  public.gallery_finish_job(uuid,uuid,text,jsonb,text),public.gallery_queue_processing(uuid,uuid),public.gallery_organize(uuid,text,uuid[],uuid) to service_role;
commit;
