-- "How did you find me?" on the public inquiry form.
--
-- What the client TELLS us, kept apart from what the site MEASURES:
-- visitor_sessions (utm_*, first/latest_referrer) is still reached through
-- inquiries.anonymous_session_id and is never written from this answer, and
-- this answer is never derived from a referrer. Payments already link back
-- through payments.inquiry_id, so paid bookings can be compared by source.
--
-- Nullable and additive: older inquiries and unanswered submissions stay NULL
-- (unknown), never a guessed value.
alter table public.inquiries
  add column if not exists self_reported_source text,
  add column if not exists self_reported_source_detail text;

alter table public.inquiries
  drop constraint if exists inquiries_self_reported_source_check,
  drop constraint if exists inquiries_self_reported_source_detail_check;

-- Keys mirror INQUIRY_SOURCE_OPTIONS in lib/inquirySource.ts.
alter table public.inquiries
  add constraint inquiries_self_reported_source_check check (
    self_reported_source is null
    or self_reported_source in (
      'instagram', 'google', 'tiktok', 'reddit', 'referral', 'returning_client', 'other'
    )
  ),
  add constraint inquiries_self_reported_source_detail_check check (
    self_reported_source_detail is null
    or (self_reported_source = 'other' and char_length(self_reported_source_detail) <= 120)
  );

comment on column public.inquiries.self_reported_source is
  'Client''s own answer to "How did you find me?" on the inquiry form. NULL = not answered or submitted before the question existed. Separate from measured attribution (visitor_sessions via anonymous_session_id).';
comment on column public.inquiries.self_reported_source_detail is
  'Optional free-text "Where?" when self_reported_source = ''other''.';
