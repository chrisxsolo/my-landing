-- Only the server may claim unlinked rows after verifying the current email.
-- Authenticated reads require the durable account ID, even for a matching JWT email.
begin;
set local lock_timeout = '3s';
alter policy "Clients can view their own sessions" on public.client_sessions
  using (client_user_id = (select auth.uid()));
commit;
