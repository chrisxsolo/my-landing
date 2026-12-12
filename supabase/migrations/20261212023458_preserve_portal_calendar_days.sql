-- Keep session_date for compatibility with scheduling and booking approvals.
-- Pacific evenings can also be midnight UTC. A date alone stays on its own day.
alter table public.client_sessions add column if not exists session_day date;
comment on column public.client_sessions.session_day is
  'Studio calendar day. A matching UTC midnight means date only. Null indicates a legacy or external writer.';
