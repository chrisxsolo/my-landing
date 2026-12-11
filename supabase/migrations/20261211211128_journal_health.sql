-- Independent of publication success. One private row per live or timed story.
-- Recovery after rolling back the worker: drop trigger journal_recheck on public.blog_posts;
-- retain journal_health for diagnosis. No article depends on these results.
create table public.journal_health (
  post_id bigint primary key references public.blog_posts(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','checking','verified','warnings','failed')),
  due_at timestamptz not null,
  lease uuid, checked_at timestamptz,
  attempts int not null default 0,
  issues text[] not null default '{}'
);
alter table public.journal_health enable row level security;
revoke all on public.journal_health from public, anon, authenticated;
grant select, update, insert, delete on public.journal_health to service_role;
create index journal_check_due on public.journal_health(due_at);
insert into public.journal_health (post_id,due_at)
select id,greatest(now(),published_at) from public.blog_posts
where not is_unpublished and published_at is not null and (case when coalesce(cardinality(sites),0)=0 then category='professional' else sites @> array['professional'] end);

create function public.enqueue_journal_check() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  if new.is_unpublished or new.published_at is null or not coalesce(case when coalesce(cardinality(new.sites),0)=0 then new.category='professional' else 'professional'=any(new.sites) end,false) then
    delete from public.journal_health where post_id=new.id;
  elsif tg_op='INSERT' or row(old.content_modified_at,old.is_unpublished,old.published_at,old.sites)
      is distinct from row(new.content_modified_at,new.is_unpublished,new.published_at,new.sites) then
    insert into public.journal_health(post_id,due_at) values(new.id,new.published_at)
    on conflict(post_id) do update set status='pending',due_at=excluded.due_at,attempts=0,lease=null,checked_at=null,issues='{}';
  end if;
  return new;
end $$;
revoke all on function public.enqueue_journal_check() from public, anon, authenticated;
create trigger journal_recheck after insert or update on public.blog_posts
for each row execute function public.enqueue_journal_check();

-- Claim at most one article per tick. A new version invalidates an old lease.
create function public.claim_journal_check() returns setof public.journal_health
language sql security invoker set search_path='' as $$
  update public.journal_health
  set lease=gen_random_uuid(), due_at=now()+interval '3 minutes',
      attempts=attempts+1, status='checking'
  where post_id = (select h.post_id from public.journal_health h where h.due_at<=now()
    order by h.due_at,h.post_id limit 1 for update skip locked)
  returning *;
$$;

-- Aggregate counts only. Never send a visitor ID, IP address or raw event to the dashboard.
create function public.journal_engagement() returns table(path text, views bigint, clicks bigint)
language sql stable security invoker set search_path='' as $$
  select e.path, count(*) filter(where e.event_type='page_view'),count(*) filter(where e.event_type='cta_click')
  from public.content_events e
  where e.created_at>=now()-interval '28 days' and e.path like '/blog/%'
  group by e.path;
$$;
revoke all on function public.claim_journal_check(),public.journal_engagement() from public,anon,authenticated;
grant execute on function public.claim_journal_check(),public.journal_engagement() to service_role;
