-- Apply before deploying the readers. No existing post or revision is rewritten.
-- Recovery: roll back the application FIRST, retaining this additive schema.
-- Old service-role code does not filter is_unpublished. Before reverting that
-- code, confirm no hidden rows exist or keep the new visibility filters in place.
-- Keep RLS enabled, preserve blog_post_slugs, and retain the five-argument
-- publisher for rolling deployments. To disable the new writer independently,
-- revoke execute on publish_reviewed_blog_post_draft(uuid,uuid,uuid,jsonb,int,boolean)
-- from service_role. Existing content, history and the old RPC stay intact.
alter table public.blog_posts
  add column if not exists seo_title text,
  add column if not exists content_modified_at timestamptz,
  add column if not exists is_unpublished boolean not null default false;
alter table public.blog_post_drafts add column if not exists seo_title text;
create index if not exists blog_post_drafts_published_post_idx
  on public.blog_post_drafts(published_post_id);

alter table public.blog_posts enable row level security;
drop policy if exists public_read_published_blog_posts on public.blog_posts;
create policy public_read_published_blog_posts on public.blog_posts for select
  to public using (not is_unpublished and published_at <= now());

-- Every current or former slug belongs to exactly one post. The target is
-- always resolved by id, even following multiple renames or a revision restore.
create table if not exists public.blog_post_slugs (
  slug text primary key,
  post_id bigint not null references public.blog_posts(id) on delete cascade
);
create index if not exists blog_post_slugs_post_idx on public.blog_post_slugs(post_id);
alter table public.blog_post_slugs enable row level security;
alter table public.blog_post_slugs force row level security;
revoke all on public.blog_post_slugs from public, anon, authenticated;
grant select on public.blog_post_slugs to service_role;
insert into public.blog_post_slugs(slug,post_id)
select slug,id from public.blog_posts where slug is not null
on conflict do nothing;
-- Import unambiguous former URLs of surviving articles only.
insert into public.blog_post_slugs(slug,post_id)
select r.snapshot->>'slug',min(r.post_id)
from public.blog_post_revisions r join public.blog_posts b on b.id=r.post_id
where r.snapshot->>'slug' ~ '^[a-z0-9]+(-[a-z0-9]+)*$'
  and r.operation='update'
group by r.snapshot->>'slug' having count(distinct r.post_id)=1
on conflict do nothing;

create or replace function public.reserve_blog_post_slug()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.blog_post_slugs(slug,post_id) values(new.slug,new.id)
    on conflict(slug) do nothing;
  if not exists (select from public.blog_post_slugs where slug=new.slug and post_id=new.id) then
    raise exception 'slug conflict: this URL belongs to another article' using errcode='23505';
  end if;
  return new;
end $$;
revoke all on function public.reserve_blog_post_slug() from public, anon, authenticated;
drop trigger if exists reserve_blog_post_slug on public.blog_posts;
create trigger reserve_blog_post_slug after insert or update of slug on public.blog_posts
for each row execute function public.reserve_blog_post_slug();

-- Saving, changing visibility and the obsolete keywords field do not refresh dates.
create or replace function public.mark_blog_content_change()
returns trigger language plpgsql set search_path = '' as $$
begin
  if row(new.title,new.body,new.slug,new.category,new.sites,new.cover_image_url,new.cover_image_alt,
         new.extra_image_urls,new.extra_image_alts,new.og_image_url,new.seo_title,new.meta_description)
     is distinct from
     row(old.title,old.body,old.slug,old.category,old.sites,old.cover_image_url,old.cover_image_alt,
         old.extra_image_urls,old.extra_image_alts,old.og_image_url,old.seo_title,old.meta_description)
  then new.content_modified_at := statement_timestamp();
  else new.content_modified_at := old.content_modified_at;
  end if;
  return new;
end $$;
revoke all on function public.mark_blog_content_change() from public, anon, authenticated;
drop trigger if exists mark_blog_content_change on public.blog_posts;
create trigger mark_blog_content_change before update on public.blog_posts
for each row execute function public.mark_blog_content_change();

-- The worker can die after commit and before revalidation. Store recovery
-- paths in that same commit for both scheduled engine and standalone posts.
create or replace function public.queue_blog_cache_refresh()
returns trigger language plpgsql set search_path = '' as $$
declare target_slug text;
begin
  if new.state='published' and old.state <> 'published' and new.published_target_type='blog_post' then
    select slug into target_slug from public.blog_posts where id=new.published_target_id::bigint;
    if found then
      new.refresh_pending := true;
      new.refresh_paths := jsonb_build_array('/blog','/blog/'||target_slug,'/blog/category/[category]','/sitemap.xml','/');
    end if;
  end if;
  return new;
end $$;
revoke all on function public.queue_blog_cache_refresh() from public, anon, authenticated;
drop trigger if exists queue_blog_cache_refresh on public.publication_schedules;
create trigger queue_blog_cache_refresh before update of state on public.publication_schedules
for each row execute function public.queue_blog_cache_refresh();

-- Versioned successor to the 20261106000001 RPC. The previous signature stays
-- available until old application instances have drained. Even direct publish
-- checks the reviewed revision under the draft lock, after image promotion.
create or replace function public.publish_reviewed_blog_post_draft(
  p_draft_id uuid,
  p_schedule_id uuid,
  p_claim_token uuid,
  p_images jsonb,
  p_expected_revision int,
  p_allow_early boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_d public.blog_post_drafts%rowtype;
  v_s public.publication_schedules%rowtype;
  v_img jsonb;
  v_cover_url text; v_cover_alt text;
  v_extra_urls text[] := '{}'; v_extra_alts text[] := '{}';
  v_post_id bigint;
  v_i int := 0;
begin
  select * into v_d from public.blog_post_drafts where id = p_draft_id for update;
  if not found then raise exception 'draft not found'; end if;

  if v_d.status = 'published' then
    if v_d.published_post_id is null then raise exception 'published post not found'; end if;
    -- A repeat delivery after a committed publication: settle the claimed
    -- schedule (under its token) so it cannot be reclaimed forever, create nothing.
    if p_schedule_id is not null then
      update public.publication_schedules
         set state = 'published', published_at = coalesce(published_at, v_d.published_at, now()),
             published_target_type = 'blog_post', published_target_id = v_d.published_post_id::text,
             claim_token = null, lease_expires_at = null, next_attempt_at = null, last_error = null, updated_at = now()
       where id = p_schedule_id and blog_draft_id = p_draft_id and state = 'processing' and claim_token = p_claim_token;
    end if;
    return jsonb_build_object('already_published', true, 'post_id', v_d.published_post_id, 'slug', v_d.slug);
  end if;

  if v_d.revision is distinct from p_expected_revision then
    raise exception 'content changed since review (revision % was reviewed, % is current)', p_expected_revision, v_d.revision;
  end if;
  if jsonb_typeof(p_images) is distinct from 'array' then raise exception 'images must be a JSON array'; end if;
  if jsonb_array_length(p_images) <> jsonb_array_length(v_d.images) then
    raise exception 'draft is incomplete: image count does not match the reviewed draft';
  end if;

  if p_schedule_id is null then
    -- A direct Publish now must not race a schedule: the queue owns a scheduled draft.
    if exists (select 1 from public.publication_schedules s
               where s.blog_draft_id = p_draft_id and s.state in ('queued', 'processing', 'blocked', 'failed')) then
      raise exception 'draft is scheduled — publish it through its schedule';
    end if;
  else
    select * into v_s from public.publication_schedules where id = p_schedule_id for update;
    if not found then raise exception 'schedule not found'; end if;
    if v_s.state = 'published' then
      return jsonb_build_object('already_published', true, 'post_id', v_d.published_post_id, 'slug', v_d.slug);
    end if;
    if v_s.state <> 'processing' or v_s.claim_token is null or v_s.claim_token is distinct from p_claim_token then
      raise exception 'schedule claim is not current (state=%)', v_s.state;
    end if;
    if v_s.target_kind <> 'blog_draft' or v_s.blog_draft_id <> p_draft_id then
      raise exception 'schedule does not target this draft';
    end if;
    if not coalesce(p_allow_early,false) and v_s.due_at > now() then raise exception 'schedule is not due yet'; end if;
    if v_d.revision <> v_s.source_revision then
      raise exception 'content changed since it was scheduled (revision % was reviewed, % is current)',
        v_s.source_revision, v_d.revision;
    end if;
  end if;

  if length(trim(v_d.title)) = 0 or length(trim(v_d.body)) = 0 then
    raise exception 'draft is incomplete: a title and a body are required';
  end if;
  if v_d.slug !~ '^[a-z0-9]+(-[a-z0-9]+)*$' then
    raise exception 'draft is incomplete: the slug must be lowercase kebab-case';
  end if;
  if exists (select 1 from public.blog_posts b where b.slug = v_d.slug) then
    raise exception 'slug conflict: % already exists (an existing post is never assumed ours)', v_d.slug;
  end if;

  for v_img in select * from jsonb_array_elements(coalesce(p_images, '[]'::jsonb)) loop
    -- The caller (lib/contentPublishing/blogDraftImages) already pinned the
    -- origin to this project's public storage; http is only the local stack.
    if v_img->>'url' is null or v_img->>'url' !~ '^https?://' then
      raise exception 'image % is not a public url', v_i;
    end if;
    if v_i = 0 then
      v_cover_url := v_img->>'url'; v_cover_alt := coalesce(v_img->>'alt', '');
    else
      v_extra_urls := v_extra_urls || (v_img->>'url');
      v_extra_alts := v_extra_alts || coalesce(v_img->>'alt', '');
    end if;
    v_i := v_i + 1;
  end loop;

  insert into public.blog_posts (
    title, body, slug, category, sites, cover_image_url, extra_image_urls,
    cover_image_alt, extra_image_alts, og_image_url,
    seo_title, meta_description, meta_keywords, published_at
  ) values (
    v_d.title, v_d.body, v_d.slug, v_d.category, v_d.sites, v_cover_url, v_extra_urls,
    nullif(v_cover_alt, ''), v_extra_alts, v_cover_url,
    v_d.seo_title, nullif(trim(coalesce(v_d.meta_description, '')), ''), nullif(trim(coalesce(v_d.meta_keywords, '')), ''), now()
  ) returning id into v_post_id;

  if v_cover_url is not null then
    insert into public.image_library (title, alt, image_url, source_type, source_post_id, source_post_slug, source_role, in_portfolio)
    values (v_d.title || ' cover', coalesce(nullif(v_cover_alt, ''), v_d.title), v_cover_url, 'journal', v_post_id, v_d.slug, 'cover', false)
    on conflict (source_post_id, source_role, image_url) do nothing;
  end if;
  for v_i in 1 .. coalesce(array_length(v_extra_urls, 1), 0) loop
    insert into public.image_library (title, alt, image_url, source_type, source_post_id, source_post_slug, source_role, in_portfolio)
    values (v_d.title, coalesce(nullif(v_extra_alts[v_i], ''), v_d.title), v_extra_urls[v_i], 'journal', v_post_id, v_d.slug, 'gallery', false)
    on conflict (source_post_id, source_role, image_url) do nothing;
  end loop;

  update public.blog_post_drafts
     set status = 'published', published_post_id = v_post_id, published_at = now(), updated_at = now()
   where id = p_draft_id;

  if p_schedule_id is not null then
    update public.publication_schedules
       set state = 'published', published_at = now(),
           published_target_type = 'blog_post', published_target_id = v_post_id::text,
           claim_token = null, lease_expires_at = null, next_attempt_at = null, last_error = null, updated_at = now()
     where id = p_schedule_id;
  end if;

  return jsonb_build_object('already_published', false, 'post_id', v_post_id, 'slug', v_d.slug);
end;
$$;

revoke all on function public.publish_reviewed_blog_post_draft(uuid,uuid,uuid,jsonb,int,boolean) from public, anon, authenticated;
grant execute on function public.publish_reviewed_blog_post_draft(uuid,uuid,uuid,jsonb,int,boolean) to service_role;
