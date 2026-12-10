-- Additive, service-only client gallery metadata. No existing client rows change.
begin;
create table public.client_galleries (
  id uuid primary key default gen_random_uuid(), slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(title) between 1 and 160),
  status text not null default 'draft' check (status in ('draft','published','archived','deleted')),
  privacy text not null default 'client_only' check (privacy in ('client_only','password','unlisted','public')),
  client_name text not null default '', client_email text not null default '',
  client_session_id uuid references public.client_sessions(id) on delete set null,
  inquiry_id bigint references public.inquiries(id) on delete set null,
  invoice_id uuid references public.invoices(id) on delete set null,
  contract_id uuid references public.contracts(id) on delete set null,
  session_date date, location text not null default '', category text not null default '', welcome_message text not null default '',
  is_practice boolean not null default false, password_hash text, download_pin_hash text,
  access_version integer not null default 1, revision integer not null default 1, cover_photo_id uuid,
  downloads_enabled boolean not null default true, individual_downloads boolean not null default true,
  gallery_downloads boolean not null default true, original_downloads boolean not null default true,
  web_downloads boolean not null default true, require_download_email boolean not null default false,
  expires_at timestamptz, deleted_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check (not is_practice or (inquiry_id is null and client_session_id is null and invoice_id is null and contract_id is null)),
  check (status <> 'published' or privacy <> 'password' or password_hash is not null)
);
create index client_galleries_client_idx on public.client_galleries(client_session_id);
create index client_galleries_inquiry_idx on public.client_galleries(inquiry_id);
create index client_galleries_invoice_idx on public.client_galleries(invoice_id);
create index client_galleries_contract_idx on public.client_galleries(contract_id);
create index client_galleries_status_idx on public.client_galleries(status,created_at desc);
create index client_galleries_email_idx on public.client_galleries(lower(client_email));

create table public.gallery_photos (
  id uuid primary key default gen_random_uuid(), gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  original_filename text not null check (length(original_filename) between 1 and 240), original_key text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0), checksum text not null check (checksum ~ '^[a-f0-9]{64}$'),
  status text not null default 'queued' check (status in ('queued','uploading','processing','ready','failed')),
  width integer, height integer, capture_date timestamptz, sort_order integer not null default 0,
  hidden boolean not null default false, version integer not null default 1, upload_id text,
  derivatives jsonb not null default '{}', error text, uploaded_at timestamptz, created_at timestamptz not null default now(),
  unique (gallery_id,id)
);
create index gallery_photos_order_idx on public.gallery_photos(gallery_id,sort_order,id);
create index gallery_photos_checksum_idx on public.gallery_photos(gallery_id,checksum,size_bytes);
alter table public.client_galleries add constraint gallery_cover_member_fk foreign key (id,cover_photo_id)
  references public.gallery_photos(gallery_id,id) deferrable initially deferred;

create table public.gallery_sets (
  id uuid primary key default gen_random_uuid(), gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  name text not null check (length(name) between 1 and 120), sort_order integer not null default 0, cover_photo_id uuid,
  unique(gallery_id,id), foreign key(gallery_id,cover_photo_id) references public.gallery_photos(gallery_id,id) deferrable initially deferred
);
create table public.gallery_photo_sets (
  gallery_id uuid not null, set_id uuid not null, photo_id uuid not null, sort_order integer not null default 0,
  primary key(set_id,photo_id), foreign key(gallery_id,set_id) references public.gallery_sets(gallery_id,id) on delete cascade,
  foreign key(gallery_id,photo_id) references public.gallery_photos(gallery_id,id) on delete cascade
);
create index gallery_photo_sets_photo_idx on public.gallery_photo_sets(gallery_id,photo_id);

create table public.gallery_jobs (
  id uuid primary key default gen_random_uuid(), gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  photo_id uuid, kind text not null check(kind in ('process','zip','purge')),
  status text not null default 'queued' check(status in ('queued','running','ready','failed')),
  attempts integer not null default 0, payload jsonb not null default '{}', result jsonb not null default '{}',
  progress integer not null default 0 check(progress between 0 and 100), error text,
  lease_token uuid, lease_until timestamptz, expires_at timestamptz, created_at timestamptz not null default now(),
  foreign key(gallery_id,photo_id) references public.gallery_photos(gallery_id,id) on delete cascade
);
create unique index gallery_one_process_job_idx on public.gallery_jobs(photo_id) where kind='process' and status in ('queued','running');
create index gallery_jobs_claim_idx on public.gallery_jobs(status,lease_until,created_at);
create index gallery_jobs_gallery_idx on public.gallery_jobs(gallery_id,kind);
create table public.gallery_access_sessions (
  token_hash text primary key, gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  access_version integer not null, kind text not null check(kind in ('invite','session')),
  email text not null default '', verified_client boolean not null default false,
  expires_at timestamptz not null, created_at timestamptz not null default now()
);
create index gallery_access_gallery_idx on public.gallery_access_sessions(gallery_id);
create table public.gallery_activity (
  id bigint generated always as identity primary key, gallery_id uuid references public.client_galleries(id) on delete set null,
  event text not null, details jsonb not null default '{}', created_at timestamptz not null default now()
);
create index gallery_activity_gallery_idx on public.gallery_activity(gallery_id,created_at desc);
create table public.gallery_rate_limits (key text primary key, attempts integer not null default 1, window_start timestamptz not null default now());

create function public.gallery_changed() returns trigger language plpgsql set search_path=public as $$
begin
  if new.is_practice is distinct from old.is_practice then raise exception 'Practice identity is immutable'; end if;
  if old.status='deleted' and new.status<>'deleted' and exists(select 1 from gallery_jobs where gallery_id=old.id and kind='purge' and status in ('queued','running')) then
    raise exception 'Permanent deletion is already in progress';
  end if;
  new.updated_at=now();
  if (new.status,new.privacy,new.password_hash,new.download_pin_hash,new.expires_at,new.client_email,
      new.downloads_enabled,new.individual_downloads,new.gallery_downloads,new.original_downloads,new.web_downloads,new.require_download_email)
    is distinct from (old.status,old.privacy,old.password_hash,old.download_pin_hash,old.expires_at,old.client_email,
      old.downloads_enabled,old.individual_downloads,old.gallery_downloads,old.original_downloads,old.web_downloads,old.require_download_email) then
    new.access_version=old.access_version+1;
  end if;
  return new;
end $$;
create trigger gallery_changed before update on public.client_galleries for each row execute function public.gallery_changed();
create function public.gallery_content_changed() returns trigger language plpgsql set search_path=public as $$
begin
  update public.client_galleries set revision=revision+1 where id=coalesce(new.gallery_id,old.gallery_id);
  return coalesce(new,old);
end $$;
create trigger gallery_photos_changed after insert or update or delete on public.gallery_photos for each row execute function public.gallery_content_changed();
create trigger gallery_membership_changed after insert or update or delete on public.gallery_photo_sets for each row execute function public.gallery_content_changed();

do $$ declare t text; begin
  foreach t in array array['client_galleries','gallery_photos','gallery_sets','gallery_photo_sets','gallery_jobs','gallery_access_sessions','gallery_activity','gallery_rate_limits'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('alter table public.%I force row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
revoke all on function public.gallery_changed(),public.gallery_content_changed() from public,anon,authenticated;
grant execute on function public.gallery_changed(),public.gallery_content_changed() to service_role;
grant usage,select on sequence public.gallery_activity_id_seq to service_role;
commit;
