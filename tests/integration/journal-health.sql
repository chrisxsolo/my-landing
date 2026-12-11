-- Run on an empty disposable PostgreSQL instance only, e.g. via psql -v ON_ERROR_STOP=1.
begin;
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.blog_posts(id bigint primary key, slug text, published_at timestamptz, content_modified_at timestamptz, is_unpublished boolean, sites text[], category text default 'professional');
create table public.content_events(path text, event_type text, created_at timestamptz);
\i supabase/migrations/20261211211128_journal_health.sql
insert into blog_posts values (1,'live',now(),null,false,'{professional}'),(2,'future',now()+interval '1 day',null,false,'{professional}'),(3,'hidden',now(),null,true,'{professional}');
insert into content_events values('/blog/live','cta_click',now());
do $$
begin
 if has_table_privilege('anon','journal_health','select') or has_function_privilege('authenticated','claim_journal_check()','execute') then raise exception 'unauthorized'; end if;
 if (select post_id from claim_journal_check()) is distinct from 1 then raise exception 'not claimed'; end if;
 if exists(select from claim_journal_check()) then raise exception 'duplicate lease or private post'; end if;
 if (select clicks from journal_engagement()) is distinct from 1 then raise exception 'analytics'; end if;
 update blog_posts set content_modified_at=clock_timestamp() where id=1;
 if (select post_id from claim_journal_check()) is distinct from 1 then raise exception 'change lost'; end if;
 update blog_posts set is_unpublished=true where id=1;
 if exists(select from journal_health where post_id=1) then raise exception 'stale result'; end if;
end $$;
rollback;
