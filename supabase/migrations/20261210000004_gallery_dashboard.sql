begin;
create function public.gallery_dashboard(p_practice boolean default false) returns jsonb language sql stable set search_path=public as $$
  with photo_totals as (
    select p.gallery_id,count(*) filter(where p.status='ready') as photo_count,
      coalesce(sum(p.size_bytes) filter(where p.uploaded_at is not null),0) as original_bytes,
      coalesce(sum((select coalesce(sum((d.value->>'bytes')::bigint),0) from jsonb_each(p.derivatives) d)),0) as derivative_bytes
    from gallery_photos p group by p.gallery_id
  ), zip_totals as (
    select j.gallery_id,coalesce(sum((part->>'bytes')::bigint),0) as zip_bytes from gallery_jobs j,
      lateral jsonb_array_elements(coalesce(j.result->'parts','[]')) part where j.kind='zip' group by j.gallery_id
  ), gallery_totals as (
    select g.id,g.status,g.expires_at,coalesce(p.photo_count,0) as photos,
      coalesce(p.original_bytes,0) as originals,coalesce(p.derivative_bytes,0) as derivatives,coalesce(z.zip_bytes,0) as zips
    from client_galleries g left join photo_totals p on p.gallery_id=g.id left join zip_totals z on z.gallery_id=g.id where g.is_practice=p_practice
  ) select jsonb_build_object(
    'total',count(*) filter(where status<>'deleted'),'published',count(*) filter(where status='published' and (expires_at is null or expires_at>now())),
    'draft',count(*) filter(where status='draft'),'archived',count(*) filter(where status='archived'),
    'expired',count(*) filter(where status='published' and expires_at<=now()),
    'photos',coalesce(sum(photos),0),'original_bytes',coalesce(sum(originals),0),'derivative_bytes',coalesce(sum(derivatives),0),
    'zip_bytes',coalesce(sum(zips),0),'storage_bytes',coalesce(sum(originals+derivatives+zips),0),
    'per_gallery',coalesce(jsonb_agg(jsonb_build_object('id',id,'photo_count',photos,'storage_bytes',originals+derivatives+zips)),'[]')
  ) from gallery_totals;
$$;
revoke all on function public.gallery_dashboard(boolean) from public,anon,authenticated;
grant execute on function public.gallery_dashboard(boolean) to service_role;
commit;
