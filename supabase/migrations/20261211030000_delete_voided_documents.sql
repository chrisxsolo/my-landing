-- Remove voided documents from the workspace without destroying signed agreements or ledger evidence.
alter table public.invoices add column deleted_at timestamptz;
alter table public.contracts add column deleted_at timestamptz;
alter table public.invoices add constraint invoices_deleted_only_when_void check (deleted_at is null or status = 'void');
alter table public.contracts add constraint contracts_deleted_only_when_void check (deleted_at is null or status = 'void');

-- Service-role only, with row locking so issuing/voiding and deleting cannot race.
create or replace function public.delete_invoice_document(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare
  v public.invoices%rowtype;
  report_id uuid;
begin
  select * into v from public.invoices where id = p_id for update;
  if not found then raise exception 'invoice_not_found'; end if;
  if v.deleted_at is not null then return; end if;
  if v.status = 'void' then
    for report_id in select id from public.invoice_payment_reports where invoice_id = p_id and status = 'pending' loop
      perform public.resolve_invoice_payment_report(p_id, report_id, 'dismissed', null, 'Voided invoice deleted from workspace.', 'admin');
    end loop;
    -- Revoke unsent claims too: a worker may have claimed a report before this transaction.
    update public.invoice_payment_reports
      set notification_status = 'exhausted', notification_lease_until = null,
          notification_error = 'Cancelled because the voided invoice was deleted.'
      where invoice_id = p_id and notification_status <> 'sent';
    update public.invoices set deleted_at = now() where id = p_id;
    insert into public.invoice_events(invoice_id, kind, actor) values (p_id, 'deleted', 'admin');
  elsif v.status = 'draft' and v.sent_at is null then
    delete from public.invoices where id = p_id;
  else
    raise exception 'invoice_issued_cannot_be_deleted';
  end if;
end $$;

create or replace function public.delete_contract_document(p_id uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare v public.contracts%rowtype;
begin
  select * into v from public.contracts where id = p_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.deleted_at is not null then return; end if;
  if v.status = 'void' then
    update public.contracts set deleted_at = now() where id = p_id;
    insert into public.contract_events(contract_id, kind, actor) values (p_id, 'deleted', 'admin');
  elsif v.status = 'draft' and v.sent_at is null then
    delete from public.contracts where id = p_id;
  else
    raise exception 'contract_issued_cannot_be_deleted';
  end if;
end $$;

revoke all on function public.delete_invoice_document(uuid) from public, anon, authenticated;
revoke all on function public.delete_contract_document(uuid) from public, anon, authenticated;
grant execute on function public.delete_invoice_document(uuid) to service_role;
grant execute on function public.delete_contract_document(uuid) to service_role;
