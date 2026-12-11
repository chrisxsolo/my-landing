-- Synthetic rollback-only checks. No email operations and no retained records.
begin;
do $$
declare
  invoice_id uuid; contract_id uuid; session_id uuid; result jsonb; version integer;
begin
  insert into public.client_sessions(client_email,client_name)
    values('recovery-verification@example.invalid','Synthetic recovery') returning id into session_id;
  insert into public.invoices(client_email,client_name,client_session_id,status,link_expires_at,due_date)
    values('recovery-verification@example.invalid','Synthetic recovery',session_id,'sent',now()-interval '1 day','2099-05-01') returning id into invoice_id;
  if public.renew_expired_client_document('invoice',invoice_id,2) is not null then raise exception 'ASSERT: stale version renewed'; end if;
  result := public.renew_expired_client_document('invoice',invoice_id,1);
  if result is null or (result->>'version')::integer <> 2 or result->>'email' <> 'recovery-verification@example.invalid' then raise exception 'ASSERT: renewal failed'; end if;
  if not exists(select 1 from public.invoices where id=invoice_id and link_version=2 and link_expires_at>now()+interval '29 days' and due_date='2099-05-01') then raise exception 'ASSERT: renewal changed deadline or failed rotation'; end if;
  if public.renew_expired_client_document('invoice',invoice_id,1) is not null then raise exception 'ASSERT: old link renewed twice'; end if;
  update public.invoices set link_expires_at=now()-interval '1 day' where id=invoice_id;
  if public.renew_expired_client_document('invoice',invoice_id,2) is not null then raise exception 'ASSERT: recovery cooldown bypassed'; end if;
  update public.invoices set client_email='RECOVERY-VERIFICATION@example.invalid' where id=invoice_id;
  if not exists(select 1 from public.invoices where id=invoice_id and link_version=2 and client_session_id=session_id) then raise exception 'ASSERT: case-only email revoked link'; end if;
  update public.invoices set client_email='different-verification@example.invalid' where id=invoice_id;
  if not exists(select 1 from public.invoices where id=invoice_id and link_version=3 and client_session_id is null) then raise exception 'ASSERT: recipient change did not revoke link or unlink session'; end if;
  update public.invoices set client_email='recovery-verification@example.invalid' where id=invoice_id;
  if not exists(select 1 from public.invoices where id=invoice_id and link_version=4) then raise exception 'ASSERT: returning recipient reused previous link'; end if;
  insert into public.contracts(client_email,client_name,status,link_expires_at,sign_by,document_text,document_sha256)
    values('recovery-verification@example.invalid','Synthetic recovery','sent',now()-interval '1 day','2099-05-01','Synthetic frozen agreement',repeat('a',64)) returning id into contract_id;
  result := public.renew_expired_client_document('contract',contract_id,1);
  if result is null or (result->>'version')::integer <> 2 then raise exception 'ASSERT: contract renewal failed'; end if;
  if not exists(select 1 from public.contracts where id=contract_id and sign_by='2099-05-01' and document_text='Synthetic frozen agreement' and document_sha256=repeat('a',64)) then raise exception 'ASSERT: contract evidence changed'; end if;
  if (select count(*) from public.client_document_recoveries where document_id in (invoice_id,contract_id)) <> 2 then raise exception 'ASSERT: recovery audit claims incorrect'; end if;
end $$;
rollback;
