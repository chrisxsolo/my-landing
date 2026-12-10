-- Run after migrations 02–10. All gallery data/RPCs are server-only.
do $$ declare t text; f regprocedure; role_name text; begin
  foreach t in array array['client_galleries','gallery_photos','gallery_sets','gallery_photo_sets','gallery_jobs','gallery_access_sessions','gallery_activity','gallery_rate_limits','gallery_presets','gallery_delivery_drafts','gallery_storage_settings','gallery_storage_snapshots','gallery_favorite_lists','gallery_favorite_items','gallery_browser_cleanup'] loop
    if not exists(select 1 from pg_class where oid=('public.'||t)::regclass and relrowsecurity and relforcerowsecurity) then
      raise exception 'RLS missing for %',t;
    end if;
    foreach role_name in array array['anon','authenticated'] loop
      if has_table_privilege(role_name,'public.'||t,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') then
        raise exception 'Browser grant present for %: %',t,role_name;
      end if;
    end loop;
    if not has_table_privilege('service_role','public.'||t,'SELECT,INSERT,UPDATE,DELETE') then
      raise exception 'Service grant missing for %',t;
    end if;
  end loop;
  -- Explicit browser signatures ensure new lifecycle functions were installed.
  foreach t in array array['gallery_accept_browser_upload(uuid,uuid)','gallery_begin_browser_processing(uuid,uuid,integer,jsonb)',
    'gallery_finish_browser_processing(uuid,uuid,uuid,integer)','gallery_cancel_browser_processing(uuid,uuid,uuid)',
    'gallery_begin_browser_purge(uuid,integer)','gallery_finish_browser_purge(uuid)',
    'gallery_retain_browser_attempt()','gallery_retain_purged_prefix()','gallery_retire_expired_browser_attempts()'] loop
    if to_regprocedure('public.'||t) is null then raise exception 'Missing function %',t; end if;
  end loop;
  for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname like 'gallery\_%' escape '\' loop
    if has_function_privilege('anon',f,'EXECUTE') or has_function_privilege('authenticated',f,'EXECUTE') then
      raise exception 'Privileged gallery function exposed: %',f;
    end if;
    if not has_function_privilege('service_role',f,'EXECUTE') then
      raise exception 'Service execute grant missing: %',f;
    end if;
  end loop;
end $$;
