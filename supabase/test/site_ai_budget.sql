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
  if a is null or b is null then raise exception 'Exact cap rejected'; end if;
  if public.reserve_site_ai(1) is not null then raise exception 'Exceeded cap'; end if;
  if public.reserve_site_ai(-1) is not null then raise exception 'Negative hold'; end if;
  if public.reserve_site_ai(null) is not null then raise exception 'Null hold'; end if;
  if public.settle_site_ai(a,19000001) then raise exception 'Excess charge'; end if;
  if public.settle_site_ai(a,-1) then raise exception 'Negative charge'; end if;
  if not public.settle_site_ai(a,1234) then raise exception 'Valid charge rejected'; end if;
  if public.settle_site_ai(a,0) then raise exception 'Charge changed twice'; end if;
  if public.site_ai_month() <> '{"held":1000000,"spent":1234}'::jsonb then
    raise exception 'Incorrect remaining balance';
  end if;
  if public.reserve_site_ai(18998767) is not null then raise exception 'Exceeded remaining balance'; end if;
  if public.reserve_site_ai(18998766) is null then raise exception 'Exact balance rejected'; end if;
end $$;
rollback;
