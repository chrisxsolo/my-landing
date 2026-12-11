-- Local synthetic verification; all records roll back. No emails, issuance or gallery operations.
begin;
do $$
declare
  inquiry bigint; other_inquiry bigint; template uuid; request_id uuid := gen_random_uuid();
  invoice jsonb; contract jsonb; result jsonb; repeated jsonb;
begin
  if has_function_privilege('anon','public.prepare_dot_booking_drafts(uuid,text,jsonb,jsonb)','execute')
    or has_function_privilege('authenticated','public.prepare_dot_booking_drafts(uuid,text,jsonb,jsonb)','execute')
    or has_table_privilege('anon','public.dot_crm_draft_requests','select')
    or has_table_privilege('authenticated','public.dot_crm_draft_requests','insert')
  then raise exception 'ASSERT: connector database boundary is public'; end if;
  if not has_function_privilege('service_role','public.prepare_dot_booking_drafts(uuid,text,jsonb,jsonb)','execute')
  then raise exception 'ASSERT: server role cannot prepare drafts'; end if;
  insert into public.inquiries(name,email,message) values('Synthetic Dot Client','dot-test@example.invalid','Synthetic verification') returning id into inquiry;
  insert into public.inquiries(name,email,message) values('Synthetic Dot Client','dot-test@example.invalid','Synthetic verification') returning id into other_inquiry;
  insert into public.contract_templates(name,body,countersign_required) values('Synthetic Dot Template','Synthetic contract [CLIENT_NAME] [TOTAL_FEE]',true) returning id into template;
  invoice := jsonb_build_object('fields',jsonb_build_object('inquiry_id',inquiry,'client_name','Synthetic Dot Client','client_email','dot-test@example.invalid','session_date','2027-05-16','session_time','17:30 (America/Los_Angeles)','location','Synthetic campus','review_reasons',jsonb_build_array('Review before sending')),
    'items','[{"kind":"custom","name":"Synthetic session","quantity":1,"unit_cents":42500}]'::jsonb,
    'schedule','[{"kind":"retainer","label":"Retainer","amount_cents":21250,"due_date":"2027-05-01"},{"kind":"balance","label":"Balance","amount_cents":21250,"due_date":"2027-05-16"}]'::jsonb);
  contract := jsonb_build_object('inquiry_id',inquiry,'template_id',template,'template_version',1,'title','Synthetic Dot Template','body','Synthetic contract [CLIENT_NAME] [TOTAL_FEE]',
    'client_name','Synthetic Dot Client','client_email','dot-test@example.invalid','countersign_required',true,'variables','{"TOTAL_FEE":"$425.00"}'::jsonb,'review_reasons',jsonb_build_array('Review before sending'));
  -- A contract failure must roll back the invoice that was saved immediately before it.
  begin
    perform public.prepare_dot_booking_drafts(gen_random_uuid(),repeat('a',64),invoice,contract || jsonb_build_object('title',repeat('x',201)));
    raise exception 'ASSERT: invalid contract succeeded';
  exception when check_violation then null; end;
  if exists(select 1 from public.invoices where inquiry_id=inquiry) then raise exception 'ASSERT: partial invoice survived'; end if;
  set local role service_role;
  result := public.prepare_dot_booking_drafts(request_id,repeat('a',64),invoice,contract);
  reset role;
  repeated := public.prepare_dot_booking_drafts(request_id,repeat('a',64),invoice,contract);
  if result->>'invoice_id' is distinct from repeated->>'invoice_id' or repeated->>'reused' <> 'true' then raise exception 'ASSERT: retry duplicated records'; end if;
  if not exists(select 1 from public.invoices where id=(result->>'invoice_id')::uuid and status='draft' and sent_at is null and total_cents=42500)
    or not exists(select 1 from public.contracts where id=(result->>'contract_id')::uuid and status='draft' and sent_at is null and invoice_id=(result->>'invoice_id')::uuid)
  then raise exception 'ASSERT: documents are not linked drafts'; end if;
  if exists(select 1 from public.invoice_emails where invoice_id=(result->>'invoice_id')::uuid)
    or exists(select 1 from public.contract_emails where contract_id=(result->>'contract_id')::uuid)
    or exists(select 1 from public.client_galleries where inquiry_id=inquiry)
  then raise exception 'ASSERT: draft operation sent email or created gallery'; end if;
  begin
    perform public.prepare_dot_booking_drafts(request_id,repeat('b',64),invoice,contract);
    raise exception 'ASSERT: changed request ID payload accepted';
  exception when others then if sqlerrm <> 'crm_request_conflict' then raise; end if; end;
  begin
    perform public.prepare_dot_booking_drafts(gen_random_uuid(),repeat('a',64),invoice,contract);
    raise exception 'ASSERT: duplicate booking documents accepted';
  exception when others then if sqlerrm <> 'crm_existing_documents' then raise; end if; end;
  invoice := jsonb_set(invoice,'{fields,inquiry_id}',to_jsonb(other_inquiry));
  contract := jsonb_set(contract,'{inquiry_id}',to_jsonb(other_inquiry));
  begin
    perform public.prepare_dot_booking_drafts(gen_random_uuid(),repeat('a',64),invoice,jsonb_set(contract,'{template_version}','2'));
    raise exception 'ASSERT: stale template accepted';
  exception when others then if sqlerrm <> 'crm_template_changed' then raise; end if; end;
  update public.inquiries set email='changed@example.invalid' where id=other_inquiry;
  begin
    perform public.prepare_dot_booking_drafts(gen_random_uuid(),repeat('a',64),invoice,contract);
    raise exception 'ASSERT: mismatched recipient accepted';
  exception when others then if sqlerrm <> 'crm_booking_mismatch' then raise; end if; end;
  delete from public.invoices where id=(result->>'invoice_id')::uuid;
  invoice := jsonb_set(invoice,'{fields,inquiry_id}',to_jsonb(inquiry));
  contract := jsonb_set(contract,'{inquiry_id}',to_jsonb(inquiry));
  begin
    perform public.prepare_dot_booking_drafts(request_id,repeat('a',64),invoice,contract);
    raise exception 'ASSERT: deleted draft silently recreated';
  exception when others then if sqlerrm <> 'crm_records_removed' then raise; end if; end;
end $$;
rollback;
