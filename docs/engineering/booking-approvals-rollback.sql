-- Only for an empty deployment. For a populated workflow use the flag rollback.
-- Reconcile migration history separately before applying the forward migration again.
begin;
lock table public.booking_approvals, public.booking_approval_events in access exclusive mode;
do $$
begin
  if exists(select from public.booking_approvals) or exists(select from public.booking_approval_events)
    then raise exception 'Existing approvals or audit history. Use feature flags instead.';
  end if;
end $$;
drop trigger booking_invoice_guard on public.invoices;
drop trigger booking_contract_guard on public.contracts;
drop trigger booking_session_guard on public.client_sessions;
alter table public.client_sessions drop column booking_review_pending;
drop trigger booking_invoice_mail on public.invoice_emails;
drop trigger booking_contract_mail on public.contract_emails;
drop trigger booking_audit on public.booking_approvals;
drop view public.booking_approval_queue;
drop function public.claim_booking_delivery(uuid,integer,text,text,text,boolean,integer);
drop function public.save_booking_review(bigint,integer,jsonb);
drop function public.finish_booking_delivery(uuid,integer,text,text);
drop function public.booking_fingerprint(uuid,uuid);
drop function public.guard_booking_document();
drop function public.guard_booking_session();
drop function public.guard_booking_mail();
drop function public.audit_booking_approval();
drop table public.booking_approval_events;
drop table public.booking_approvals;
commit;
