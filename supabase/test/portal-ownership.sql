-- Disposable stack only. The baseline omits column grants, so mirror the historical client grant.
begin;
grant select (id, client_email, client_user_id) on public.client_sessions to authenticated;
insert into auth.users(id) values ('00000000-0000-4000-8000-000000000011'), ('00000000-0000-4000-8000-000000000012');
insert into public.client_sessions(client_email,client_user_id,current_status) values
 ('portal-check@example.invalid','00000000-0000-4000-8000-000000000012','booked'),
 ('portal-check@example.invalid',null,'booked'),
 ('edited@example.invalid','00000000-0000-4000-8000-000000000011','booked');
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-4000-8000-000000000011","email":"portal-check@example.invalid","role":"authenticated"}';
do $$ begin
  if exists(select id from public.client_sessions where client_user_id is distinct from auth.uid()) then
    raise exception 'Email matching must not disclose unclaimed or foreign sessions';
  end if;
  if (select count(id) from public.client_sessions where client_user_id=auth.uid()) <> 1 then
    raise exception 'The owner lost their session after a contact edit';
  end if;
end $$;
-- A normal admin session edit must not need access to private approval records.
reset role;
insert into public.admin_users(user_id,email) values ('00000000-0000-4000-8000-000000000011','portal-admin@example.invalid');
grant update (location) on public.client_sessions to authenticated;
set local role authenticated;
do $$ begin
  update public.client_sessions set location='Test studio' where client_email='edited@example.invalid';
  if not found then raise exception 'Admin lost access to ordinary sessions'; end if;
end $$;
rollback;
