-- Service-only financial, signature and image writes must remain private.
do $$
declare
  relation regclass;
  routine text;
begin
  foreach relation in array array['public.client_sessions'::regclass,
    'public.invoices'::regclass, 'public.contracts'::regclass, 'public.payments'::regclass,
    'public.invoice_payment_reports'::regclass, 'public.gallery_photos'::regclass,
    'public.gallery_jobs'::regclass, 'public.client_galleries'::regclass] loop
    if not (select relrowsecurity from pg_class where oid=relation)
       or not exists (select 1 from pg_constraint where conrelid=relation and contype='p')
       or has_table_privilege('anon',relation,'INSERT,UPDATE,DELETE') then
      raise exception 'Expected protected table with primary key: %', relation;
    end if;
  end loop;
  foreach routine in array array['save_invoice','record_invoice_payment','sign_contract_by_link'] loop
    if not exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname=routine)
       or exists (select 1 from pg_proc where pronamespace='public'::regnamespace and proname=routine
         and (has_function_privilege('anon',oid,'execute')
           or has_function_privilege('authenticated',oid,'execute')
           or not has_function_privilege('service_role',oid,'execute')
           or (prosecdef and not coalesce(array_to_string(proconfig,',') like '%search_path=%',false)))) then
      raise exception 'Unexpected RPC access or missing routine: %', routine;
    end if;
  end loop;
  if not exists (select 1 from pg_attribute where attrelid='public.blog_posts'::regclass
    and attname='content_modified_at' and not attisdropped) then
    raise exception 'Journal revisions missing';
  end if;
end $$;
