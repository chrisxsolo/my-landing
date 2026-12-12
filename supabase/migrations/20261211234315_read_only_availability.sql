-- Restore the intended lockdown even when platform default privileges gave
-- API roles write access to the automatically updatable, owner-executed view.
begin;
set local lock_timeout = '3s';
alter table public.availability enable row level security;
revoke all on public.availability from public, anon, authenticated;
revoke all on public.availability_public from public, anon, authenticated;
grant select on public.availability_public to anon, authenticated;
commit;
