-- Run only in an isolated test stack. All fixture writes roll back.
begin;
do $$
declare
  role_name text;
begin
  foreach role_name in array array['anon','authenticated'] loop
    if has_table_privilege(role_name,'public.availability_public','INSERT,UPDATE,DELETE')
      or has_table_privilege(role_name,'public.availability','SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
      or not has_table_privilege(role_name,'public.availability_public','SELECT') then
      raise exception 'Unexpected availability grants for %', role_name;
    end if;
  end loop;
end $$;
set local role service_role;
insert into public.availability(date,status,note) values
  ('2099-11-01','available','morning'),('2099-11-02','booked','synthetic private note');
set local role anon;
do $$ begin
  if (select count(*) from public.availability_public where
    (date='2099-11-01' and note='morning') or (date='2099-11-02' and note is null)) <> 2 then
    raise exception 'Incorrect public availability projection';
  end if;
end $$;
rollback;
