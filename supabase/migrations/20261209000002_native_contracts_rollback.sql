-- Rollback for 20261209000002_native_contracts.sql.
-- Removes the native contract tables and functions, signatures included.
-- Export signed contracts first: this is not reversible. The private
-- "contracts" storage bucket and its files are left in place on purpose.

drop function if exists public.set_contract_final_pdf(uuid, text, text);
drop function if exists public.rotate_contract_link(uuid, integer, text);
drop function if exists public.record_contract_view(uuid, text);
drop function if exists public.void_contract(uuid, text, text);
drop function if exists public.decline_contract(uuid, text, text);
drop function if exists public.sign_contract(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text);
drop function if exists public.confirm_contract_verification(uuid, text, text, integer, integer);
drop function if exists public.issue_contract(uuid, integer, text, integer, text);
drop function if exists public.save_contract(uuid, integer, jsonb, text);

drop table if exists public.contract_emails;
drop table if exists public.contract_events;
drop table if exists public.contract_signatures;
drop table if exists public.contract_verifications;
drop table if exists public.contracts;
drop table if exists public.contract_template_versions;
drop table if exists public.contract_templates;
drop table if exists public.contract_settings;

drop function if exists public.contracts_guard();
drop function if exists public.contract_templates_keep_version();
drop sequence if exists public.contract_number_seq;
