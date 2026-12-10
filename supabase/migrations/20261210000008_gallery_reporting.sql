begin;
create function public.gallery_save_preset(p_id uuid,p_name text,p_settings jsonb,p_default boolean)
returns public.gallery_presets language plpgsql set search_path=public as $$
declare result public.gallery_presets;
begin
  lock table public.gallery_presets in share row exclusive mode;
  if p_default then update public.gallery_presets set is_default=false where is_default; end if;
  insert into public.gallery_presets(id,name,settings,is_default) values(p_id,p_name,p_settings,p_default)
  on conflict(id) do update set name=excluded.name,settings=excluded.settings,is_default=excluded.is_default returning * into result;
  return result;
end $$;
revoke all on function public.gallery_save_preset(uuid,text,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.gallery_save_preset(uuid,text,jsonb,boolean) to service_role;
create function public.gallery_storage_report(p_practice boolean)
returns jsonb language sql stable set search_path=public as $$
with photos as (
  select p.gallery_id,count(*) filter(where status='ready') photos,
    coalesce(sum(size_bytes) filter(where uploaded_at is not null),0) originals,
    coalesce(sum(coalesce((derivatives->'preview'->>'bytes')::bigint,0)+coalesce((derivatives->'fullscreen'->>'bytes')::bigint,0)),0) previews,
    coalesce(sum((derivatives->'thumbnail'->>'bytes')::bigint),0) thumbnails,
    coalesce(sum((derivatives->'web'->>'bytes')::bigint),0) web
  from gallery_photos p group by gallery_id
), zips as (
  select j.gallery_id,sum((part->>'bytes')::bigint) zips from gallery_jobs j,
    lateral jsonb_array_elements(coalesce(j.result->'parts','[]')) part
  where j.kind='zip' group by j.gallery_id
)
select coalesce(jsonb_agg(jsonb_build_object('id',g.id,'title',g.title,'client_name',g.client_name,'client_email',g.client_email,'status',g.status,
  'originals',coalesce(p.originals,0),'previews',coalesce(p.previews,0),'thumbnails',coalesce(p.thumbnails,0),
  'web',coalesce(p.web,0),'zips',coalesce(z.zips,0),'photos',coalesce(p.photos,0))),'[]')
from client_galleries g left join photos p on p.gallery_id=g.id left join zips z on z.gallery_id=g.id where g.is_practice=p_practice;
$$;
create function public.gallery_activity_summary(p_gallery uuid)
returns jsonb language sql stable set search_path=public as $$
select jsonb_build_object(
  'visits',count(*) filter(where event='gallery_visit'),
  'first_visit',min(created_at) filter(where event='gallery_visit'),
  'latest_visit',max(created_at) filter(where event='gallery_visit'),
  'invitation_visits',count(*) filter(where event='gallery_visit' and details->>'identity'='invitation'),
  'verified_visits',count(*) filter(where event='gallery_visit' and details->>'identity'='verified'),
  'favorite_additions',count(*) filter(where event='favorite_added'),
  'submissions',count(*) filter(where event='favorites_submitted'),
  'download_requests',count(*) filter(where event in ('individual_download_requested','gallery_download_requested')))
from gallery_activity where gallery_id=p_gallery;
$$;
revoke all on function public.gallery_storage_report(boolean),public.gallery_activity_summary(uuid) from public,anon,authenticated;
grant execute on function public.gallery_storage_report(boolean),public.gallery_activity_summary(uuid) to service_role;
notify pgrst,'reload schema';
commit;
