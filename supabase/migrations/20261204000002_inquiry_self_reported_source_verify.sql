-- Verify for 20261204000002_inquiry_self_reported_source (read-only).
do $$
declare
  missing text;
  guessed int;
begin
  select string_agg(col, ', ') into missing
  from unnest(array['self_reported_source', 'self_reported_source_detail']) as col
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema = 'public' and c.table_name = 'inquiries'
      and c.column_name = col and c.is_nullable = 'YES'
  );
  if missing is not null then
    raise exception 'inquiries is missing nullable columns: %', missing;
  end if;

  select string_agg(con, ', ') into missing
  from unnest(array[
    'inquiries_self_reported_source_check', 'inquiries_self_reported_source_detail_check'
  ]) as con
  where not exists (
    select 1 from pg_constraint
    where conrelid = 'public.inquiries'::regclass and conname = con
  );
  if missing is not null then
    raise exception 'inquiries is missing constraints: %', missing;
  end if;

  -- A detail without "other" would mean a source was written some other way.
  select count(*) into guessed
  from public.inquiries
  where self_reported_source_detail is not null and self_reported_source is distinct from 'other';
  if guessed > 0 then
    raise exception '% inquiries carry a source detail without source = other', guessed;
  end if;
end $$;
