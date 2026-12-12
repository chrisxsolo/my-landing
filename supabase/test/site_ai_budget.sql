-- Transactional smoke test on a fresh ledger. Leaves no usage behind.
begin;
set local role service_role;
do $$
declare a uuid; b uuid;
begin
  if public.site_ai_month() <> '{"held":0,"spent":0}'::jsonb then
    raise exception 'Use an empty test ledger';
  end if;
  a := public.reserve_site_ai(19000000);
  b := public.reserve_site_ai(1000000);
  if a is null or b is null or public.reserve_site_ai(1) is not null
    or public.reserve_site_ai(-1) is not null or public.reserve_site_ai(null) is not null
    or public.settle_site_ai(a,19000001) or public.settle_site_ai(a,-1)
    or not public.settle_site_ai(a,1234) or public.settle_site_ai(a,0)
    or public.site_ai_month() <> '{"held":1000000,"spent":1234}'::jsonb
    or public.reserve_site_ai(18998767) is not null
    or public.reserve_site_ai(18998766) is null
  then raise exception 'Unexpected budget enforcement'; end if;
end $$;
rollback;
