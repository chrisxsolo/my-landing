alter table public.inquiries
  drop constraint if exists inquiries_self_reported_source_detail_check,
  drop constraint if exists inquiries_self_reported_source_check,
  drop column if exists self_reported_source_detail,
  drop column if exists self_reported_source;
