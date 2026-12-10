-- Native contracts (2026-12-09): the CRM's own contract templates, contracts
-- and electronic signatures, so a booking no longer needs a Pixieset contract.
--
-- A contract is a draft until it is issued. Issuing freezes the exact text the
-- client will read (document_text) and its SHA-256 (document_sha256). Every
-- signature names that hash, and the database refuses a signature for any
-- other text.
--
-- Invariants the database holds on its own:
--   * an issued contract's text, hash, parties and number never change
--   * an issued contract holds no unfilled [FIELD]
--   * one signature per party per contract, each bound to the frozen hash
--   * a client signature needs a verified, unused, unexpired email grant
--   * the photographer's signature is only ever recorded by an explicit call
--   * signatures and contract_events are append-only for the application role
--   * an issued contract is never deleted, only voided or superseded
--
-- Additive and idempotent. Service role only: every table has RLS forced and
-- no policies; the public contract page reads through the server after it has
-- verified a signed link.

create sequence if not exists public.contract_number_seq start with 3001;

-- ── settings (singleton) ────────────────────────────────────────────────────
-- The photographer's name and notice email are typed in by the photographer:
-- nothing is seeded.
create table if not exists public.contract_settings (
  id                          smallint primary key default 1,
  photographer_name           text not null default '' check (length(photographer_name) <= 200),
  photographer_email          text not null default '' check (length(photographer_email) <= 320),
  confirmation_emails_enabled boolean not null default false,
  reminders_enabled           boolean not null default false,
  sign_within_days            integer not null default 0 check (sign_within_days between 0 and 365),
  updated_at                  timestamptz not null default now(),
  constraint contract_settings_singleton check (id = 1)
);

insert into public.contract_settings (id) values (1)
on conflict (id) do nothing;

-- ── templates ───────────────────────────────────────────────────────────────
-- The live row is the current version. Every earlier wording is kept in
-- contract_template_versions by a trigger, so an edit never loses the text a
-- past contract was drawn from.
create table if not exists public.contract_templates (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (length(btrim(name)) between 1 and 160),
  service_keys         text[] not null default '{}',
  body                 text not null check (length(body) between 1 and 60000),
  countersign_required boolean not null default true,
  version              integer not null default 1,
  archived_at          timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);

create table if not exists public.contract_template_versions (
  template_id          uuid not null references public.contract_templates(id) on delete cascade,
  version              integer not null,
  name                 text not null,
  service_keys         text[] not null,
  body                 text not null,
  countersign_required boolean not null,
  saved_at             timestamptz not null default now(),
  primary key (template_id, version)
);

create or replace function public.contract_templates_keep_version()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.body is distinct from old.body or new.name is distinct from old.name
     or new.countersign_required is distinct from old.countersign_required
     or new.service_keys is distinct from old.service_keys then
    insert into public.contract_template_versions (template_id, version, name, service_keys, body, countersign_required, saved_at)
    values (old.id, old.version, old.name, old.service_keys, old.body, old.countersign_required, old.updated_at)
    on conflict (template_id, version) do nothing;
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end $$;

create or replace trigger contract_templates_keep_version
before update on public.contract_templates
for each row execute function public.contract_templates_keep_version();

-- ── contracts ───────────────────────────────────────────────────────────────
-- The client's name and email are copied onto the contract, and the links to
-- the inquiry, invoice and template are "set null": deleting any of those
-- never removes or blanks a signed agreement.
create table if not exists public.contracts (
  id                    uuid primary key default gen_random_uuid(),
  contract_number       integer not null default nextval('public.contract_number_seq'),
  inquiry_id            bigint references public.inquiries(id) on delete set null,
  invoice_id            uuid references public.invoices(id) on delete set null,
  template_id           uuid references public.contract_templates(id) on delete set null,
  template_version      integer,
  status                text not null default 'draft' check (status in ('draft', 'sent', 'declined', 'void')),
  title                 text not null default '' check (length(title) <= 200),
  client_name           text not null default '' check (length(client_name) <= 200),
  client_email          text not null default '' check (length(client_email) <= 320),
  service_key           text not null default '',
  service_label         text not null default '',
  session_date          date,
  variables             jsonb not null default '{}'::jsonb,
  body                  text not null default '' check (length(body) <= 60000),
  countersign_required  boolean not null default true,
  review_reasons        jsonb not null default '[]'::jsonb,
  sign_by               date,
  document_text         text check (document_text is null or length(document_text) <= 80000),
  document_sha256       text check (document_sha256 is null or document_sha256 ~ '^[0-9a-f]{64}$'),
  link_version          integer not null default 1,
  link_expires_at       timestamptz,
  sent_at               timestamptz,
  first_viewed_at       timestamptz,
  last_viewed_at        timestamptz,
  view_count            integer not null default 0,
  client_signed_at      timestamptz,
  photographer_signed_at timestamptz,
  completed_at          timestamptz,
  declined_at           timestamptz,
  decline_reason        text check (decline_reason is null or length(decline_reason) <= 1000),
  voided_at             timestamptz,
  void_reason           text,
  supersedes_id         uuid references public.contracts(id) on delete set null,
  superseded_by_id      uuid references public.contracts(id) on delete set null,
  final_pdf_path        text,
  final_pdf_sha256      text check (final_pdf_sha256 is null or final_pdf_sha256 ~ '^[0-9a-f]{64}$'),
  revision              integer not null default 1,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  constraint contracts_number_unique unique (contract_number),
  constraint contracts_issued_has_document check (status = 'draft' or (document_text is not null and document_sha256 is not null))
);

create index if not exists contracts_inquiry_idx on public.contracts (inquiry_id);
create index if not exists contracts_invoice_idx on public.contracts (invoice_id) where invoice_id is not null;
create index if not exists contracts_status_idx on public.contracts (status, created_at desc);

comment on table public.contracts is
  'Native CRM contracts. document_text and document_sha256 are frozen when the contract is issued; signatures name that hash.';

-- ── email verification before a client signs ────────────────────────────────
-- Only hashes are stored: the code and the signing grant never rest here.
create table if not exists public.contract_verifications (
  id               uuid primary key default gen_random_uuid(),
  contract_id      uuid not null references public.contracts(id) on delete cascade,
  email            text not null,
  code_hash        text not null,
  expires_at       timestamptz not null,
  attempts         integer not null default 0,
  verified_at      timestamptz,
  grant_hash       text,
  grant_expires_at timestamptz,
  used_at          timestamptz,
  created_at       timestamptz not null default now()
);

create index if not exists contract_verifications_contract_idx on public.contract_verifications (contract_id, created_at desc);

-- ── signatures (append-only) ────────────────────────────────────────────────
-- "restrict": a contract that carries a signature cannot be deleted.
create table if not exists public.contract_signatures (
  id               uuid primary key default gen_random_uuid(),
  contract_id      uuid not null references public.contracts(id) on delete restrict,
  role             text not null check (role in ('client', 'photographer')),
  signer_name      text not null check (length(btrim(signer_name)) between 2 and 200),
  signer_email     text not null check (length(signer_email) between 3 and 320),
  method           text not null check (method in ('typed', 'drawn')),
  signature_text   text not null default '' check (length(signature_text) <= 200),
  signature_png    text check (signature_png is null or length(signature_png) <= 400000),
  document_sha256  text not null check (document_sha256 ~ '^[0-9a-f]{64}$'),
  consent_version  text not null check (length(consent_version) between 1 and 40),
  consent_text     text not null check (length(consent_text) between 1 and 6000),
  intent_text      text not null check (length(intent_text) between 1 and 600),
  verification_id  uuid references public.contract_verifications(id) on delete set null,
  ip_address       text not null default '' check (length(ip_address) <= 80),
  user_agent       text not null default '' check (length(user_agent) <= 400),
  signed_at        timestamptz not null default now(),
  constraint contract_signatures_one_per_party unique (contract_id, role),
  constraint contract_signatures_has_mark check (
    (method = 'typed' and length(btrim(signature_text)) >= 2) or (method = 'drawn' and signature_png is not null))
);

comment on table public.contract_signatures is
  'Append-only. One row per party; signed_at is the database clock and document_sha256 is the frozen contract text.';

-- ── audit trail (append-only) ───────────────────────────────────────────────
create table if not exists public.contract_events (
  id          bigint generated always as identity primary key,
  contract_id uuid not null references public.contracts(id) on delete cascade,
  kind        text not null check (length(kind) between 1 and 60),
  actor       text not null default 'system',
  detail      jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

create index if not exists contract_events_contract_idx on public.contract_events (contract_id, id);

-- ── email log: one row per send attempt, unique per idempotency key ─────────
create table if not exists public.contract_emails (
  id               uuid primary key default gen_random_uuid(),
  contract_id      uuid not null references public.contracts(id) on delete cascade,
  kind             text not null check (kind in ('contract', 'reminder', 'code', 'signed', 'completed')),
  idempotency_key  text not null check (length(idempotency_key) between 8 and 120),
  to_email         text not null,
  subject          text not null,
  status           text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  gmail_message_id text,
  error            text check (error is null or length(error) <= 1000),
  created_at       timestamptz not null default now(),
  sent_at          timestamptz,
  constraint contract_emails_idempotency_key unique (idempotency_key)
);

create index if not exists contract_emails_contract_idx on public.contract_emails (contract_id, created_at desc);

-- ── private storage for completed PDFs ──────────────────────────────────────
-- No anon or authenticated storage policies: only the server reads or writes.
insert into storage.buckets (id, name, public)
values ('contracts', 'contracts', false)
on conflict (id) do nothing;

-- ── triggers ────────────────────────────────────────────────────────────────
create or replace trigger contracts_set_updated_at
before update on public.contracts
for each row execute function public.set_updated_at();

create or replace trigger contract_settings_set_updated_at
before update on public.contract_settings
for each row execute function public.set_updated_at();

-- Once issued, the agreement itself is fixed: its text, hash, parties, number
-- and signing requirement. Signing times and the stored PDF are written once,
-- and a signing time needs its signature to be on record.
create or replace function public.contracts_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'draft' or old.sent_at is not null then
      raise exception 'contract_issued_cannot_be_deleted';
    end if;
    return old;
  end if;
  if old.status = 'draft' then return new; end if;
  if new.status = 'draft'
     or new.document_text is distinct from old.document_text
     or new.document_sha256 is distinct from old.document_sha256
     or new.body is distinct from old.body
     or new.variables is distinct from old.variables
     or new.client_name is distinct from old.client_name
     or new.client_email is distinct from old.client_email
     or new.countersign_required is distinct from old.countersign_required
     or new.contract_number is distinct from old.contract_number
     or new.sent_at is distinct from old.sent_at then
    raise exception 'contract_terms_locked';
  end if;
  if (old.client_signed_at is not null and new.client_signed_at is distinct from old.client_signed_at)
     or (old.photographer_signed_at is not null and new.photographer_signed_at is distinct from old.photographer_signed_at)
     or (old.completed_at is not null and new.completed_at is distinct from old.completed_at)
     or (old.final_pdf_sha256 is not null and (new.final_pdf_sha256 is distinct from old.final_pdf_sha256
                                             or new.final_pdf_path is distinct from old.final_pdf_path)) then
    raise exception 'contract_terms_locked';
  end if;
  -- A signing time is only ever written beside the signature it reports.
  if (new.client_signed_at is not null and old.client_signed_at is null
        and not exists (select 1 from public.contract_signatures where contract_id = new.id and role = 'client'))
     or (new.photographer_signed_at is not null and old.photographer_signed_at is null
        and not exists (select 1 from public.contract_signatures where contract_id = new.id and role = 'photographer'))
     or (new.completed_at is not null and old.completed_at is null
        and (select count(*) from public.contract_signatures where contract_id = new.id)
            < case when new.countersign_required then 2 else 1 end) then
    raise exception 'contract_terms_locked';
  end if;
  return new;
end $$;

create or replace trigger contracts_guard
before update or delete on public.contracts
for each row execute function public.contracts_guard();

-- ── functions (each is one transaction) ─────────────────────────────────────
-- Creates (p_id null) or replaces a draft. p_expected_revision makes a save
-- from a stale editor fail instead of overwriting newer work.
create or replace function public.save_contract(p_id uuid, p_expected_revision integer, p_fields jsonb, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
  v_created boolean := p_id is null;
begin
  if v_created then
    insert into public.contracts default values returning * into v;
  else
    select * into v from public.contracts where id = p_id for update;
    if not found then raise exception 'contract_not_found'; end if;
    if v.status <> 'draft' then raise exception 'contract_terms_locked'; end if;
    if v.revision <> p_expected_revision then raise exception 'contract_conflict'; end if;
  end if;

  update public.contracts set
    inquiry_id           = nullif(p_fields->>'inquiry_id', '')::bigint,
    invoice_id           = nullif(p_fields->>'invoice_id', '')::uuid,
    template_id          = nullif(p_fields->>'template_id', '')::uuid,
    template_version     = nullif(p_fields->>'template_version', '')::integer,
    supersedes_id        = case when v_created then nullif(p_fields->>'supersedes_id', '')::uuid else supersedes_id end,
    title                = coalesce(p_fields->>'title', ''),
    client_name          = coalesce(p_fields->>'client_name', ''),
    client_email         = lower(coalesce(p_fields->>'client_email', '')),
    service_key          = coalesce(p_fields->>'service_key', ''),
    service_label        = coalesce(p_fields->>'service_label', ''),
    session_date         = nullif(p_fields->>'session_date', '')::date,
    variables            = coalesce(p_fields->'variables', '{}'::jsonb),
    body                 = coalesce(p_fields->>'body', ''),
    countersign_required = coalesce((p_fields->>'countersign_required')::boolean, true),
    review_reasons       = coalesce(p_fields->'review_reasons', '[]'::jsonb),
    sign_by              = nullif(p_fields->>'sign_by', '')::date,
    revision             = case when v_created then 1 else revision + 1 end
  where id = v.id
  returning * into v;

  insert into public.contract_events (contract_id, kind, actor)
  values (v.id, case when v_created then 'created' else 'saved' end, p_actor);
  return jsonb_build_object('id', v.id, 'contract_number', v.contract_number, 'revision', v.revision);
end $$;

-- Draft to issued. p_document_text is the contract exactly as the client will
-- read it; it is frozen here with its SHA-256. Refuses a contract with no
-- client, with anything left to review, or with a [FIELD] still unfilled.
-- A contract this one replaces is marked superseded in the same transaction.
create or replace function public.issue_contract(
  p_id uuid, p_expected_revision integer, p_document_text text, p_link_days integer default 365, p_actor text default 'admin'
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
begin
  select * into v from public.contracts where id = p_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.status = 'void' then raise exception 'contract_void'; end if;
  if v.status <> 'draft' then
    return jsonb_build_object('id', v.id, 'status', v.status, 'already_issued', true, 'document_sha256', v.document_sha256);
  end if;
  if v.revision <> p_expected_revision then raise exception 'contract_conflict'; end if;
  if btrim(v.client_name) = '' then raise exception 'contract_missing_client_name'; end if;
  if v.client_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'contract_missing_client_email'; end if;
  if jsonb_array_length(v.review_reasons) > 0 then raise exception 'contract_needs_review'; end if;
  if length(btrim(coalesce(p_document_text, ''))) < 200 then raise exception 'contract_no_text'; end if;
  if p_document_text ~ '\[[A-Z][A-Z0-9]*(_[A-Z0-9]+)*\]' then raise exception 'contract_unfilled_fields'; end if;

  update public.contracts set status = 'sent', sent_at = now(),
         document_text = p_document_text,
         document_sha256 = encode(sha256(convert_to(p_document_text, 'UTF8')), 'hex'),
         link_expires_at = now() + make_interval(days => greatest(coalesce(p_link_days, 365), 1))
   where id = v.id returning * into v;

  if v.supersedes_id is not null then
    update public.contracts set superseded_by_id = v.id
     where id = v.supersedes_id and superseded_by_id is null and status <> 'draft';
    if found then
      insert into public.contract_events (contract_id, kind, actor, detail)
      values (v.supersedes_id, 'superseded', p_actor, jsonb_build_object('by_contract_id', v.id, 'by_contract_number', v.contract_number));
    end if;
  end if;
  if v.inquiry_id is not null then
    update public.inquiries set contract_sent_at = coalesce(contract_sent_at, now()) where id = v.inquiry_id;
  end if;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'issued', p_actor, jsonb_build_object('document_sha256', v.document_sha256));
  return jsonb_build_object('id', v.id, 'status', v.status, 'already_issued', false, 'document_sha256', v.document_sha256);
end $$;

-- Checks an emailed code. A wrong code is counted here and reported in the
-- answer (raising would roll the count back). A right code turns the row
-- into a signing grant that works once, for a short time.
create or replace function public.confirm_contract_verification(
  p_contract_id uuid, p_code_hash text, p_grant_hash text, p_grant_minutes integer default 30, p_max_attempts integer default 5
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contract_verifications%rowtype;
begin
  select * into v from public.contract_verifications
   where contract_id = p_contract_id and verified_at is null
   order by created_at desc limit 1 for update;
  if not found or v.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'expired'); end if;
  if v.attempts >= p_max_attempts then return jsonb_build_object('ok', false, 'reason', 'locked'); end if;
  if v.code_hash <> p_code_hash then
    update public.contract_verifications set attempts = attempts + 1 where id = v.id;
    insert into public.contract_events (contract_id, kind, actor) values (p_contract_id, 'code_rejected', 'client');
    return jsonb_build_object('ok', false, 'reason', case when v.attempts + 1 >= p_max_attempts then 'locked' else 'wrong' end);
  end if;
  update public.contract_verifications
     set verified_at = now(), grant_hash = p_grant_hash, grant_expires_at = now() + make_interval(mins => p_grant_minutes)
   where id = v.id;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (p_contract_id, 'email_verified', 'client', jsonb_build_object('email', v.email));
  return jsonb_build_object('ok', true, 'email', v.email);
end $$;

-- Records one party's signature against the frozen text. The contract row is
-- locked, so two submissions cannot both pass; a second one for the same
-- party is refused. The client signs with an email grant; the photographer
-- signs only through this explicit call, after the client, and only when the
-- contract asks for a countersignature.
create or replace function public.sign_contract(
  p_contract_id uuid, p_role text, p_signer_name text, p_method text, p_signature_text text, p_signature_png text,
  p_document_sha256 text, p_consent_version text, p_consent_text text, p_intent_text text,
  p_grant_hash text, p_signer_email text, p_ip text, p_user_agent text
) returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
  g public.contract_verifications%rowtype;
  v_email text;
  v_done boolean;
begin
  select * into v from public.contracts where id = p_contract_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.status <> 'sent' or v.superseded_by_id is not null then raise exception 'contract_not_open'; end if;
  if v.document_sha256 is distinct from p_document_sha256 then raise exception 'contract_document_changed'; end if;
  if exists (select 1 from public.contract_signatures where contract_id = v.id and role = p_role) then
    raise exception 'contract_already_signed';
  end if;

  if p_role = 'client' then
    if v.sign_by is not null and v.sign_by < (now() at time zone 'America/Los_Angeles')::date then raise exception 'contract_expired'; end if;
    select * into g from public.contract_verifications
     where contract_id = v.id and grant_hash = p_grant_hash and verified_at is not null
     for update;
    if not found or g.used_at is not null or g.grant_expires_at < now() or lower(g.email) <> lower(v.client_email) then
      raise exception 'contract_not_verified';
    end if;
    update public.contract_verifications set used_at = now() where id = g.id;
    v_email := g.email;
  elsif p_role = 'photographer' then
    if not v.countersign_required then raise exception 'contract_no_countersignature'; end if;
    if v.client_signed_at is null then raise exception 'contract_client_first'; end if;
    if btrim(coalesce(p_signer_email, '')) = '' then raise exception 'contract_missing_photographer_email'; end if;
    v_email := p_signer_email;
  else
    raise exception 'contract_bad_role';
  end if;

  insert into public.contract_signatures (
    contract_id, role, signer_name, signer_email, method, signature_text, signature_png, document_sha256,
    consent_version, consent_text, intent_text, verification_id, ip_address, user_agent)
  values (
    v.id, p_role, btrim(p_signer_name), lower(v_email), p_method, coalesce(p_signature_text, ''), p_signature_png, v.document_sha256,
    p_consent_version, p_consent_text, p_intent_text, case when p_role = 'client' then g.id end,
    left(coalesce(p_ip, ''), 80), left(coalesce(p_user_agent, ''), 400));

  v_done := (p_role = 'photographer') or not v.countersign_required;
  update public.contracts set
    client_signed_at       = case when p_role = 'client' then now() else client_signed_at end,
    photographer_signed_at = case when p_role = 'photographer' then now() else photographer_signed_at end,
    completed_at           = case when v_done then now() else completed_at end
  where id = v.id returning * into v;

  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'signed', case when p_role = 'client' then 'client' else 'admin' end,
          jsonb_build_object('role', p_role, 'signer_name', btrim(p_signer_name), 'signer_email', lower(v_email), 'method', p_method,
                             'document_sha256', v.document_sha256, 'ip_address', left(coalesce(p_ip, ''), 80),
                             'user_agent', left(coalesce(p_user_agent, ''), 400)));
  if v_done then
    insert into public.contract_events (contract_id, kind, actor, detail)
    values (v.id, 'completed', 'system', jsonb_build_object('document_sha256', v.document_sha256));
  end if;
  return jsonb_build_object('id', v.id, 'completed', v_done, 'client_signed_at', v.client_signed_at,
                            'photographer_signed_at', v.photographer_signed_at, 'completed_at', v.completed_at);
end $$;

-- The client says no. Only an unsigned, open contract can be declined.
create or replace function public.decline_contract(p_id uuid, p_reason text, p_ip text default '')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
begin
  select * into v from public.contracts where id = p_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.status = 'declined' then return jsonb_build_object('id', v.id, 'status', v.status); end if;
  if v.status <> 'sent' or v.client_signed_at is not null or v.superseded_by_id is not null then raise exception 'contract_not_open'; end if;
  update public.contracts set status = 'declined', declined_at = now(), decline_reason = left(coalesce(p_reason, ''), 1000) where id = v.id;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'declined', 'client', jsonb_build_object('reason', left(coalesce(p_reason, ''), 1000), 'ip_address', left(coalesce(p_ip, ''), 80)));
  return jsonb_build_object('id', v.id, 'status', 'declined');
end $$;

-- Voids a contract. Its text, signatures and history all stay.
create or replace function public.void_contract(p_id uuid, p_reason text, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
begin
  select * into v from public.contracts where id = p_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.status = 'void' then return jsonb_build_object('id', v.id, 'status', 'void'); end if;
  if v.status = 'draft' then raise exception 'contract_draft_not_voidable'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'contract_void_needs_reason'; end if;
  update public.contracts set status = 'void', voided_at = now(), void_reason = p_reason where id = v.id;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'voided', p_actor, jsonb_build_object('reason', p_reason));
  return jsonb_build_object('id', v.id, 'status', 'void');
end $$;

-- A client opened the contract. The first view is written to the history.
create or replace function public.record_contract_view(p_id uuid, p_ip text default '')
returns void language plpgsql set search_path = public as $$
declare
  v_first boolean;
begin
  update public.contracts
     set first_viewed_at = coalesce(first_viewed_at, now()), last_viewed_at = now(), view_count = view_count + 1
   where id = p_id and status = 'sent'
   returning view_count = 1 into v_first;
  if v_first then
    insert into public.contract_events (contract_id, kind, actor, detail)
    values (p_id, 'viewed', 'client', jsonb_build_object('ip_address', left(coalesce(p_ip, ''), 80)));
  end if;
end $$;

-- Replaces the client link: links signed with the old version stop working.
create or replace function public.rotate_contract_link(p_id uuid, p_link_days integer default 365, p_actor text default 'admin')
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
begin
  update public.contracts set link_version = link_version + 1,
         link_expires_at = now() + make_interval(days => greatest(coalesce(p_link_days, 365), 1))
   where id = p_id returning * into v;
  if not found then raise exception 'contract_not_found'; end if;
  insert into public.contract_events (contract_id, kind, actor) values (v.id, 'link_rotated', p_actor);
  return jsonb_build_object('id', v.id, 'link_version', v.link_version, 'link_expires_at', v.link_expires_at);
end $$;

-- Records where the completed PDF is stored and its SHA-256. Written once.
create or replace function public.set_contract_final_pdf(p_id uuid, p_path text, p_sha256 text)
returns jsonb language plpgsql set search_path = public as $$
declare
  v public.contracts%rowtype;
begin
  select * into v from public.contracts where id = p_id for update;
  if not found then raise exception 'contract_not_found'; end if;
  if v.completed_at is null then raise exception 'contract_not_completed'; end if;
  if v.final_pdf_sha256 is not null then
    return jsonb_build_object('path', v.final_pdf_path, 'sha256', v.final_pdf_sha256, 'stored', false);
  end if;
  update public.contracts set final_pdf_path = p_path, final_pdf_sha256 = p_sha256 where id = v.id;
  insert into public.contract_events (contract_id, kind, actor, detail)
  values (v.id, 'pdf_stored', 'system', jsonb_build_object('pdf_sha256', p_sha256));
  return jsonb_build_object('path', p_path, 'sha256', p_sha256, 'stored', true);
end $$;

-- ── privileges ──────────────────────────────────────────────────────────────
-- Service role only. A new table gets no service_role grant by default on the
-- local test database, so the grants are spelled out here.
do $$
declare t text;
begin
  foreach t in array array['contract_settings', 'contract_templates', 'contract_template_versions', 'contracts',
                           'contract_verifications', 'contract_signatures', 'contract_events', 'contract_emails'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- Signatures, the history and past template wordings can be added to and
-- read, never edited or removed, by the app.
revoke update, delete, truncate on public.contract_signatures from service_role;
revoke update, delete, truncate on public.contract_events from service_role;
revoke update, delete, truncate on public.contract_template_versions from service_role;

revoke all on sequence public.contract_number_seq from anon, authenticated;
grant usage, select on sequence public.contract_number_seq to service_role;

do $$
declare f text;
begin
  foreach f in array array[
    'save_contract(uuid, integer, jsonb, text)', 'issue_contract(uuid, integer, text, integer, text)',
    'confirm_contract_verification(uuid, text, text, integer, integer)',
    'sign_contract(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text)',
    'decline_contract(uuid, text, text)', 'void_contract(uuid, text, text)', 'record_contract_view(uuid, text)',
    'rotate_contract_link(uuid, integer, text)', 'set_contract_final_pdf(uuid, text, text)',
    'contracts_guard()', 'contract_templates_keep_version()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
