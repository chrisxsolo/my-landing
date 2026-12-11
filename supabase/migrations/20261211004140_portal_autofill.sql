-- Portal auto-fill: a session with this flag shows its invoice, contract and
-- gallery straight from the native records, and Sync All may fill its meeting
-- point and gallery link from the client's email thread.
--
-- Additive only. The column lands as false on every session that exists
-- today, so nothing a current client sees changes; the default then flips to
-- true, so every session created from here on is filled automatically.
alter table public.client_sessions
  add column if not exists portal_autofill boolean not null default false;

alter table public.client_sessions
  alter column portal_autofill set default true;

comment on column public.client_sessions.portal_autofill is
  'When true the client portal fills invoice, contract, gallery and meeting point automatically. False on sessions created before 2026-12-11.';
