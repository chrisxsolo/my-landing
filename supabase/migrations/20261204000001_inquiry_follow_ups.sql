-- Draft-only 48-hour follow-ups for website inquiries (2026-12-04).
--
-- One row per inquiry, created only after the first real reply is verified in
-- Gmail Sent. The worker (/api/inquiry-follow-ups/worker) re-checks Gmail and
-- the inquiry at 48 hours and, when nothing has happened, writes ONE Gmail
-- draft in the reply's own thread. Nothing here, and nothing in the worker,
-- sends mail.
--
-- At-most-one is enforced twice: unique (inquiry_id), and a unique
-- idempotency_key of "<inquiry id>:<first outbound Gmail message id>".
--
-- Fails closed: the settings row ships with enabled = false, so applying this
-- migration and deploying the worker changes nothing until the switch is
-- turned on from /admin/follow-ups.
--
-- Additive and idempotent.

-- ── settings (singleton) ────────────────────────────────────────────────────
create table if not exists public.inquiry_follow_up_settings (
  id                smallint primary key default 1,
  enabled           boolean not null default false,
  -- Only first replies sent at or after this instant are drafted
  -- automatically: turning the switch on never backfills older leads.
  enabled_at        timestamptz,
  last_run_at       timestamptz,
  last_run_summary  jsonb,
  updated_at        timestamptz not null default now(),
  constraint inquiry_follow_up_settings_singleton check (id = 1)
);

insert into public.inquiry_follow_up_settings (id) values (1)
on conflict (id) do nothing;

-- ── one follow-up per inquiry ───────────────────────────────────────────────
create table if not exists public.inquiry_follow_ups (
  id                      uuid primary key default gen_random_uuid(),
  inquiry_id              bigint not null references public.inquiries(id) on delete cascade,
  idempotency_key         text not null,

  -- The verified first reply the clock runs from.
  first_reply_message_id  text not null,
  first_reply_thread_id   text not null,
  first_reply_at          timestamptz not null,
  recipient               text not null,
  due_at                  timestamptz not null,

  status                  text not null default 'waiting'
    check (status in ('waiting', 'drafted', 'needs_review', 'skipped', 'stale',
                      'sent', 'discarded', 'dismissed', 'failed')),
  reason                  text,
  detail                  text check (detail is null or length(detail) <= 2000),

  -- The Gmail draft this system created. Never a draft Chris wrote.
  gmail_draft_id          text,
  gmail_draft_message_id  text,
  draft_body              text,
  drafted_at              timestamptz,
  stale_at                timestamptz,

  snoozed_until           timestamptz,
  -- Set when Chris clears a review case ("draft it anyway").
  approved_at             timestamptz,

  attempts                int not null default 0,
  claim_token             uuid,
  claimed_at              timestamptz,
  last_checked_at         timestamptz,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint inquiry_follow_ups_one_per_inquiry unique (inquiry_id),
  constraint inquiry_follow_ups_idempotency_key unique (idempotency_key)
);

create index if not exists inquiry_follow_ups_status_due_idx
  on public.inquiry_follow_ups (status, due_at);

comment on table public.inquiry_follow_ups is
  'At most one draft-only 48-hour follow-up per inquiry. The worker creates Gmail drafts and never sends.';

create or replace trigger inquiry_follow_ups_set_updated_at
before update on public.inquiry_follow_ups
for each row execute function public.set_updated_at();

create or replace trigger inquiry_follow_up_settings_set_updated_at
before update on public.inquiry_follow_up_settings
for each row execute function public.set_updated_at();

-- Service role only. A new table gets no service_role grant by default here.
do $$
declare t text;
begin
  foreach t in array array['inquiry_follow_ups', 'inquiry_follow_up_settings'] loop
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
  end loop;
end $$;

-- ── usage ledger: a follow-up draft is its own operation ────────────────────
alter table public.ai_email_usage
  drop constraint if exists ai_email_usage_operation_check;
alter table public.ai_email_usage
  add constraint ai_email_usage_operation_check
  check (operation in ('generate', 'refine', 'polish', 'shorten', 'naturalize', 'learn', 'follow_up'));

-- ── the tick ────────────────────────────────────────────────────────────────
-- Reuses the publication worker's Vault entries (same host, same CRON_SECRET)
-- and swaps the path, so there is no second secret to set. With no credentials
-- stored the tick is a no-op, exactly like the publication tick.
create or replace function public.tick_inquiry_follow_up_worker()
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_url text; v_secret text; v_request bigint;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'publication_worker_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'publication_worker_cron_secret';
  if v_url is null or v_secret is null then
    return null;
  end if;
  v_url := replace(v_url, '/api/content-publishing/worker', '/api/inquiry-follow-ups/worker');
  if v_url !~ '^https://(www\.)?soloxsnaps\.com/api/inquiry-follow-ups/worker$' then
    return null;
  end if;
  select net.http_get(
    url := v_url,
    headers := jsonb_build_object('authorization', 'Bearer ' || v_secret, 'x-follow-up-tick', 'pg_cron'),
    timeout_milliseconds := 55000
  ) into v_request;
  return v_request;
end;
$$;

revoke all on function public.tick_inquiry_follow_up_worker() from public, anon, authenticated;

-- Every 15 minutes: a 48-hour follow-up does not need minute precision.
-- cron.schedule(name, …) replaces a job of the same name.
select cron.schedule('inquiry-follow-up-tick', '*/15 * * * *', $$select public.tick_inquiry_follow_up_worker()$$);
