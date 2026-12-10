begin;
create table public.gallery_email_shares (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  recipient text not null,
  subject text not null check(length(subject) between 1 and 200),
  message text not null check(length(message) between 1 and 10000),
  password_ciphertext text not null,
  password_hash text not null,
  access_version integer not null,
  gallery_revision integer not null,
  gallery_updated_at timestamptz not null,
  status text not null default 'draft' check(status in ('draft','sending','sent','failed','uncertain')),
  gmail_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  check(status <> 'sent' or (gmail_message_id is not null and sent_at is not null))
);
create index gallery_email_shares_gallery on public.gallery_email_shares(gallery_id,created_at desc);
alter table public.gallery_email_shares enable row level security;
alter table public.gallery_email_shares force row level security;
revoke all on public.gallery_email_shares from public, anon, authenticated;
grant all on public.gallery_email_shares to service_role;

create function public.gallery_email_claim(p_gallery uuid, p_email uuid)
returns text language plpgsql security invoker set search_path=public as $$
declare g public.client_galleries; e public.gallery_email_shares;
begin
  select * into g from public.client_galleries where id=p_gallery for update;
  if not found then raise exception 'Gallery not found'; end if;
  select * into e from public.gallery_email_shares where id=p_email and gallery_id=p_gallery for update;
  if not found then raise exception 'Email preview not found'; end if;
  if e.status='sent' then return 'already_sent'; end if;
  if e.status not in ('draft','failed') then raise exception 'This email may already have been sent. Check Gmail Sent before preparing another email.'; end if;
  if g.status<>'published' or g.purging_at is not null or (g.expires_at is not null and g.expires_at<=now()) then
    raise exception 'Publish an available gallery before sending.';
  end if;
  if e.created_at < now()-interval '24 hours' or e.gallery_updated_at is distinct from g.updated_at
     or e.gallery_revision<>g.revision or e.access_version<>g.access_version
     or lower(trim(e.recipient))<>lower(trim(g.client_email)) then
    raise exception 'The gallery changed. Preview the email again before sending.';
  end if;
  if g.privacy<>'password' or g.password_hash is distinct from e.password_hash then
    update public.client_galleries set privacy='password',password_hash=e.password_hash where id=p_gallery returning * into g;
  end if;
  update public.gallery_email_shares set status='sending',access_version=g.access_version,gallery_updated_at=g.updated_at where id=p_email;
  return 'claimed';
end $$;
revoke all on function public.gallery_email_claim(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gallery_email_claim(uuid,uuid) to service_role;
notify pgrst,'reload schema';
commit;
