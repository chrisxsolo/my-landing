-- Synthetic, rollback-only behavior verification. No email or storage operations.
-- Run after 20261211015916_booking_preparation_lifecycle.sql with a privileged test connection.
begin;
do $$
declare
  inquiry bigint; inquiry_two bigint; template uuid; request_key uuid := gen_random_uuid(); second_request uuid := gen_random_uuid();
  review jsonb; result jsonb; repeated jsonb; second_result jsonb; fields jsonb; gallery jsonb;
  v_invoice_id uuid; v_contract_id uuid; v_gallery_id uuid; v_session_id uuid; second_session uuid;
  current_version integer; count_before integer;
begin
  insert into public.inquiries(name,email,message,session_date)
    values('Bundle Verification Client','bundle-verification@example.invalid','Synthetic rollback test','2099-05-01') returning id into inquiry;
  insert into public.inquiries(name,email,message,session_date)
    values('Bundle Verification Client','bundle-verification@example.invalid','Synthetic rollback test two','2099-05-02') returning id into inquiry_two;
  insert into public.contract_templates(name,body) values('Synthetic bundle verification',repeat('Synthetic agreement. ',20)) returning id into template;
  fields := jsonb_build_object('inquiry_id',inquiry,'client_name','Bundle Verification Client','client_email','bundle-verification@example.invalid',
    'service_key','graduation','service_label','Graduation','session_date','2099-05-01','session_time','','location','Synthetic campus',
    'issue_date',current_date::text,'tax_rate_bps',0,'review_reasons','[]'::jsonb);
  gallery := '{"privacy":"client_only","design":{},"proofing":{},"downloads_enabled":true,"individual_downloads":true,"gallery_downloads":true,"original_downloads":true,"web_downloads":true,"require_download_email":false}'::jsonb;
  review := jsonb_build_object(
    'bundle',jsonb_build_object('name','Synthetic bundle','package_key','graduation:mini','template_id',template,'retainer_percent',50,'retainer_due_days',7,'balance_days_before',0,
      'prep_subject','Synthetic preparation','prep_message','Bring a synthetic cap.','questions','[{"id":"q1","label":"Preferred location?","required":true}]'::jsonb,
      'gallery_settings',gallery || '{"expiration_policy":"30d"}'::jsonb),
    'invoice',jsonb_build_object('fields',fields,'items','[{"kind":"package","catalog_key":"graduation:mini","name":"Synthetic session","description":"Synthetic","quantity":1,"unit_cents":32500}]'::jsonb,
      'schedule','[{"kind":"retainer","label":"Retainer","amount_cents":16250,"due_date":"2099-04-01"},{"kind":"balance","label":"Balance","amount_cents":16250,"due_date":"2099-05-01"}]'::jsonb),
    'contract',jsonb_build_object('inquiry_id',inquiry,'client_name','Bundle Verification Client','client_email','bundle-verification@example.invalid',
      'template_id',template,'template_version',1,'title','Synthetic agreement','body',repeat('Synthetic agreement. ',20),'variables','{}'::jsonb,'review_reasons','[]'::jsonb));
  result := public.prepare_booking_bundle(request_key,review,gallery);
  v_invoice_id := (result->>'invoice_id')::uuid; v_contract_id := (result->>'contract_id')::uuid; v_gallery_id := (result->>'gallery_id')::uuid;
  select i.client_session_id into v_session_id from public.invoices i where i.id=v_invoice_id;
  if v_session_id is null then raise exception 'ASSERT: session linkage missing'; end if;
  if not exists(select 1 from public.invoices i where i.id=v_invoice_id and i.status='draft' and not i.is_practice and i.total_cents=32500)
    or not exists(select 1 from public.contracts c where c.id=v_contract_id and c.status='draft' and c.invoice_id=v_invoice_id)
    or not exists(select 1 from public.client_galleries g where g.id=v_gallery_id and g.status='draft' and g.client_session_id=v_session_id and g.expires_at is null)
  then raise exception 'ASSERT: draft creation or expiration incorrect'; end if;
  if exists(select 1 from public.client_sessions s where s.id=v_session_id and s.session_date is not null) then raise exception 'ASSERT: unconfirmed appointment time invented'; end if;
  repeated := public.prepare_booking_bundle(request_key,review,gallery);
  if repeated->>'invoice_id' <> result->>'invoice_id' or repeated->>'reused' <> 'true' then raise exception 'ASSERT: preparation retry duplicated'; end if;
  begin
    perform public.prepare_booking_bundle(gen_random_uuid(),review,gallery);
    raise exception 'ASSERT: second preparation accepted';
  exception when others then if sqlerrm <> 'bundle_existing_documents' then raise; end if; end;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,1,1,'{"q1":"Campus"}');
    raise exception 'ASSERT: draft questionnaire accepted';
  exception when others then if sqlerrm <> 'questionnaire_link_invalid' then raise; end if; end;
  perform public.issue_invoice(v_invoice_id,365,'verification');
  select i.link_version into current_version from public.invoices i where i.id=v_invoice_id;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version+1,1,'{"q1":"Campus"}');
    raise exception 'ASSERT: revoked questionnaire accepted';
  exception when others then if sqlerrm <> 'questionnaire_link_invalid' then raise; end if; end;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version,1,'{}');
    raise exception 'ASSERT: required answer omitted';
  exception when others then if sqlerrm <> 'questionnaire_invalid' then raise; end if; end;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version,1,'{"q1":"Campus","unknown":"private"}');
    raise exception 'ASSERT: unknown question accepted';
  exception when others then if sqlerrm <> 'questionnaire_invalid' then raise; end if; end;
  perform public.submit_booking_questionnaire(v_invoice_id,current_version,1,'{"q1":"Campus"}');
  perform public.submit_booking_questionnaire(v_invoice_id,current_version,1,'{"q1":"Campus"}');
  if not exists(select 1 from public.booking_preparations b where b.invoice_id=v_invoice_id and b.revision=2 and b.answers='{"q1":"Campus"}'::jsonb and b.submitted_at is not null)
  then raise exception 'ASSERT: answers not persisted or retry changed revision'; end if;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version,1,'{"q1":"New campus"}');
    raise exception 'ASSERT: stale answer overwrite accepted';
  exception when others then if sqlerrm <> 'bundle_conflict' then raise; end if; end;
  update public.invoices i set link_expires_at=now()-interval '1 day' where i.id=v_invoice_id;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version,2,'{"q1":"New campus"}');
    raise exception 'ASSERT: expired questionnaire accepted';
  exception when others then if sqlerrm <> 'questionnaire_link_invalid' then raise; end if; end;
  update public.invoices i set link_expires_at=now()+interval '1 year',client_email='other-verification@example.invalid' where i.id=v_invoice_id;
  select i.link_version into current_version from public.invoices i where i.id=v_invoice_id;
  begin
    perform public.submit_booking_questionnaire(v_invoice_id,current_version,2,'{"q1":"New campus"}');
    raise exception 'ASSERT: changed recipient questionnaire accepted';
  exception when others then if sqlerrm <> 'questionnaire_link_invalid' then raise; end if; end;
  update public.client_galleries g set status='published' where g.id=v_gallery_id;
  if not exists(select 1 from public.client_galleries g where g.id=v_gallery_id and g.expires_at between now()+interval '29 days' and now()+interval '31 days')
  then raise exception 'ASSERT: publication did not start expiration policy'; end if;
  -- A different booking can reuse only an explicitly supplied, same-recipient session.
  review := jsonb_set(jsonb_set(review,'{invoice,fields,inquiry_id}',to_jsonb(inquiry_two)),'{contract,inquiry_id}',to_jsonb(inquiry_two));
  review := jsonb_set(review,'{invoice,fields,client_session_id}',to_jsonb(v_session_id::text));
  select count(*) into count_before from public.invoices;
  update public.inquiries set email='changed-verification@example.invalid' where id=inquiry_two;
  begin
    perform public.prepare_booking_bundle(gen_random_uuid(),review,gallery);
    raise exception 'ASSERT: changed inquiry recipient accepted';
  exception when others then if sqlerrm <> 'bundle_conflict' then raise; end if; end;
  if (select count(*) from public.invoices) <> count_before then raise exception 'ASSERT: rejected bundle left partial invoice'; end if;
  update public.inquiries set email='bundle-verification@example.invalid' where id=inquiry_two;
  second_result := public.prepare_booking_bundle(second_request,review,gallery);
  select i.client_session_id into second_session from public.invoices i where i.id=(second_result->>'invoice_id')::uuid;
  if second_session is distinct from v_session_id then raise exception 'ASSERT: explicit session was not reused'; end if;
  -- Deleting an existing draft or purging its gallery must preserve preparation history.
  update public.booking_preparations set answers='{"q1":"Keep this answer"}',submitted_at=now()
    where id=(second_result->>'id')::uuid;
  delete from public.invoices where id=(second_result->>'invoice_id')::uuid;
  begin
    perform public.prepare_booking_bundle(second_request,review,gallery);
    raise exception 'ASSERT: removed records presented as complete preparation';
  exception when others then if sqlerrm <> 'bundle_records_removed' then raise; end if; end;
  delete from public.contracts where id=(second_result->>'contract_id')::uuid;
  update public.client_galleries set status='deleted',purging_at=now()-interval '20 minutes'
    where id=(second_result->>'gallery_id')::uuid;
  if not public.gallery_finish_browser_purge((second_result->>'gallery_id')::uuid) then raise exception 'ASSERT: gallery purge did not finish'; end if;
  delete from public.inquiries where id=inquiry_two;
  if not exists(select 1 from public.booking_preparations where id=(second_result->>'id')::uuid
    and invoice_id is null and contract_id is null and gallery_id is null and inquiry_id is null
    and answers='{"q1":"Keep this answer"}'::jsonb)
  then raise exception 'ASSERT: removed records left invalid links or lost answers'; end if;
end $$;
rollback;
