do $$ declare t text; begin
  foreach t in array array['client_galleries','gallery_photos','gallery_sets','gallery_photo_sets','gallery_jobs','gallery_access_sessions','gallery_activity','gallery_rate_limits'] loop
    if not exists(select 1 from pg_class where oid=('public.'||t)::regclass and relrowsecurity and relforcerowsecurity) then
      raise exception 'RLS missing for %',t;
    end if;
    if has_table_privilege('anon','public.'||t,'SELECT') or has_table_privilege('authenticated','public.'||t,'SELECT') then
      raise exception 'Browser grant present for %',t;
    end if;
  end loop;
  if has_function_privilege('anon','public.gallery_claim_job(text)','EXECUTE') or has_function_privilege('authenticated','public.gallery_schedule_purge(uuid,integer)','EXECUTE') then
    raise exception 'Privileged gallery function exposed';
  end if;
end $$;
