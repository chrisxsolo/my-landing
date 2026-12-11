-- Run on an isolated migrated PostgreSQL fixture only. Never publish test posts on a live stack.
begin;
do $$
declare
  d uuid; s uuid; token uuid := gen_random_uuid(); p bigint; original timestamptz; result jsonb;
begin
  insert into public.blog_post_drafts (title,slug,body,seo_title)
    values ('Fixture','fixture-test-a','Body','Custom search title') returning id into d;
  begin
    perform public.publish_reviewed_blog_post_draft(d,null,null,'[]',2,true);
    raise exception 'an unreviewed revision published';
  exception when others then
    if sqlerrm not like 'content changed%' then raise; end if;
  end;
  insert into public.publication_schedules
    (blog_draft_id,target_kind,due_at,local_wall_time,time_zone,source_revision,state,claim_token)
    values (d,'blog_draft',now(),'2026-01-01T12:00','UTC',1,'processing',token) returning id into s;
  result := public.publish_reviewed_blog_post_draft(d,s,token,'[]',1,false);
  p := (result->>'post_id')::bigint;
  assert (select seo_title = 'Custom search title' from public.blog_posts where id=p);
  assert (select refresh_pending and refresh_paths ? '/blog/fixture-test-a'
       and refresh_paths ? '/sitemap.xml' from public.publication_schedules where id=s);
  assert (public.publish_reviewed_blog_post_draft(d,s,token,'[]',1,false)->>'already_published')::boolean;
  select published_at into original from public.blog_posts where id=p;
  update public.blog_posts set is_unpublished=true,meta_keywords='obsolete' where id=p;
  assert (select content_modified_at is null from public.blog_posts where id=p);
  update public.blog_posts set slug='fixture-test-b',body='changed' where id=p;
  update public.blog_posts set slug='fixture-test-c' where id=p;
  assert (select content_modified_at is not null and published_at=original from public.blog_posts where id=p);
  assert (select count(*)=3 from public.blog_post_slugs where post_id=p);
  begin
    insert into public.blog_posts (title,slug,body,category,sites)
      values ('Second','fixture-test-b','Body','professional','{professional}');
    raise exception 'reserved URL reused';
  exception when unique_violation then null;
  end;
  update public.blog_posts set slug='fixture-test-a' where id=p;
  assert not has_function_privilege('anon','public.publish_reviewed_blog_post_draft(uuid,uuid,uuid,jsonb,int,boolean)','execute');
  assert not has_table_privilege('anon','public.blog_post_slugs','select');
end $$;
set local role anon;
do $$ begin assert not exists(select 1 from public.blog_posts where slug='fixture-test-a'); end $$;
reset role;
update public.blog_posts set is_unpublished=false where slug='fixture-test-a';
set local role anon;
do $$ begin assert exists(select 1 from public.blog_posts where slug='fixture-test-a'); end $$;
reset role;
delete from public.blog_posts where slug='fixture-test-a';
do $$ begin assert not exists(select 1 from public.blog_post_slugs where slug='fixture-test-b'); end $$;
rollback;
