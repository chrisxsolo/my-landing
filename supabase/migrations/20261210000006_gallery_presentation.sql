begin;
alter table public.client_galleries
  add column design jsonb not null default '{}' check(jsonb_typeof(design)='object'),
  add column proofing jsonb not null default '{}' check(jsonb_typeof(proofing)='object');
create table public.gallery_presets (
  id uuid primary key default gen_random_uuid(),
  name text not null check(length(name) between 1 and 100),
  settings jsonb not null check(jsonb_typeof(settings)='object'),
  is_default boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index gallery_one_default_preset on public.gallery_presets(is_default) where is_default;
create table public.gallery_delivery_drafts (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  recipient text not null, subject text not null, message text not null,
  include_cover boolean not null default true,
  include_signature boolean not null default true,
  access_path text not null, access_version integer not null,
  link_expires_at timestamptz not null,
  gmail_draft_id text, gmail_message_id text,
  gmail_state text not null default 'not_created' check(gmail_state in ('not_created','creating','created','uncertain')),
  revision integer not null default 1,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index gallery_delivery_drafts_gallery on public.gallery_delivery_drafts(gallery_id,created_at desc);
create table public.gallery_storage_settings (
  id boolean primary key default true check(id),
  storage_price numeric not null default 0 check(storage_price>=0),
  operations_estimate numeric not null default 0 check(operations_estimate>=0),
  processing_estimate numeric not null default 0 check(processing_estimate>=0),
  compute_estimate numeric not null default 0 check(compute_estimate>=0),
  alert_gb numeric check(alert_gb>0), alert_cost numeric check(alert_cost>0)
);
create table public.gallery_storage_snapshots (
  day date not null, is_practice boolean not null, bytes bigint not null check(bytes>=0),
  primary key(day,is_practice)
);
do $$ declare t text; begin
  foreach t in array array['gallery_presets','gallery_delivery_drafts','gallery_storage_settings','gallery_storage_snapshots'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;
