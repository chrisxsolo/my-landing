begin;
-- These records deliberately survive gallery deletion and successful sweeps.
-- Signed PUTs that started before expiry may finish after a sweep.
create table public.gallery_browser_cleanup (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('attempt','purged_prefix')),
  gallery_id uuid not null,
  photo_id uuid,
  attempt_id uuid unique,
  keys text[] not null default '{}',
  not_before timestamptz not null,
  next_check_at timestamptz not null,
  last_checked_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind='attempt' and photo_id is not null and attempt_id is not null and cardinality(keys)=4)
    or (kind='purged_prefix' and photo_id is null and attempt_id is null and cardinality(keys)=0))
);
create unique index gallery_browser_cleanup_prefix on public.gallery_browser_cleanup(gallery_id) where kind='purged_prefix';
create index gallery_browser_cleanup_due on public.gallery_browser_cleanup(next_check_at,id);
alter table public.gallery_browser_cleanup enable row level security;
alter table public.gallery_browser_cleanup force row level security;
revoke all on public.gallery_browser_cleanup from public,anon,authenticated;
grant all on public.gallery_browser_cleanup to service_role;

create function public.gallery_retain_browser_attempt() returns trigger language plpgsql set search_path=public as $$
declare expiry timestamptz;
begin
  if old.browser_attempt is not null and old.status<>'ready'
    and (new.browser_attempt is null or old.browser_attempt->>'id' is distinct from new.browser_attempt->>'id') then
    expiry=greatest((old.browser_attempt->>'expires_at')::timestamptz,now())+interval '15 minutes';
    insert into gallery_browser_cleanup(kind,gallery_id,photo_id,attempt_id,keys,not_before,next_check_at)
      values('attempt',old.gallery_id,old.id,(old.browser_attempt->>'id')::uuid,
        array(select value->>'key' from jsonb_each(old.browser_attempt->'derivatives')),expiry,expiry)
      on conflict(attempt_id) do nothing;
  end if;
  return new;
end $$;
create trigger gallery_retain_browser_attempt before update of browser_attempt on public.gallery_photos
  for each row execute function public.gallery_retain_browser_attempt();

create function public.gallery_retain_purged_prefix() returns trigger language plpgsql set search_path=public as $$
begin
  if old.status='deleted' and old.purging_at is not null then
    insert into gallery_browser_cleanup(kind,gallery_id,not_before,next_check_at)
      values('purged_prefix',old.id,now()+interval '15 minutes',now()+interval '15 minutes')
      on conflict(gallery_id) where kind='purged_prefix' do nothing;
    delete from gallery_browser_cleanup where gallery_id=old.id and kind='attempt';
  end if;
  return old;
end $$;
create trigger gallery_retain_purged_prefix after delete on public.client_galleries
  for each row execute function public.gallery_retain_purged_prefix();

create function public.gallery_retire_expired_browser_attempts() returns integer language plpgsql set search_path=public as $$
declare p record; retired integer=0;
begin
  for p in select id,gallery_id from gallery_photos where status in ('processing','failed') and browser_attempt is not null
    and (browser_attempt->>'expires_at')::timestamptz<=now() order by gallery_id,id limit 10 loop
    perform 1 from client_galleries where id=p.gallery_id for update;
    update gallery_photos set status='failed',browser_attempt=null,error='Processing expired. Select the original file to resume.'
      where id=p.id and status in ('processing','failed') and browser_attempt is not null
      and (browser_attempt->>'expires_at')::timestamptz<=now();
    if found then retired=retired+1; end if;
  end loop;
  return retired;
end $$;
revoke all on function public.gallery_retain_browser_attempt(),public.gallery_retain_purged_prefix(),public.gallery_retire_expired_browser_attempts() from public,anon,authenticated;
grant execute on function public.gallery_retain_browser_attempt(),public.gallery_retain_purged_prefix(),public.gallery_retire_expired_browser_attempts() to service_role;
notify pgrst, 'reload schema';
commit;
