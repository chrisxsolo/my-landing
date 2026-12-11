begin;
create table public.gallery_share_secrets (
  gallery_id uuid primary key references public.client_galleries(id) on delete cascade,
  password_hash text not null,
  password_ciphertext text not null
);
alter table public.gallery_share_secrets enable row level security;
alter table public.gallery_share_secrets force row level security;
revoke all on public.gallery_share_secrets from public, anon, authenticated;
grant all on public.gallery_share_secrets to service_role;

create function public.gallery_share_password(p_gallery uuid, p_updated_at timestamptz, p_access_version integer, p_hash text, p_ciphertext text)
returns jsonb language plpgsql security invoker set search_path=public as $$
declare g public.client_galleries; s public.gallery_share_secrets;
begin
  select * into g from public.client_galleries where id=p_gallery for update;
  if not found then raise exception 'Gallery not found'; end if;
  if g.status<>'published' or g.purging_at is not null or (g.expires_at is not null and g.expires_at<=now()) then
    raise exception 'Publish an available gallery before sharing.';
  end if;
  select * into s from public.gallery_share_secrets where gallery_id=p_gallery;
  -- Concurrent share clicks reuse the installed password instead of rotating it.
  if g.privacy='password' and s.password_hash=g.password_hash then
    return jsonb_build_object('slug',g.slug,'password_ciphertext',s.password_ciphertext);
  end if;
  if g.updated_at is distinct from p_updated_at or g.access_version is distinct from p_access_version then
    raise exception 'The gallery changed. Reload it before sharing.';
  end if;
  if p_hash is null or length(p_hash)<20 or p_ciphertext is null or length(p_ciphertext)<20 then
    raise exception 'A valid collection password is required.';
  end if;
  insert into public.gallery_share_secrets(gallery_id,password_hash,password_ciphertext)
    values(p_gallery,p_hash,p_ciphertext)
    on conflict(gallery_id) do update set password_hash=excluded.password_hash,password_ciphertext=excluded.password_ciphertext;
  update public.client_galleries set privacy='password',password_hash=p_hash where id=p_gallery;
  return jsonb_build_object('slug',g.slug,'password_ciphertext',p_ciphertext);
end $$;
revoke all on function public.gallery_share_password(uuid,timestamptz,integer,text,text) from public,anon,authenticated;
grant execute on function public.gallery_share_password(uuid,timestamptz,integer,text,text) to service_role;
notify pgrst,'reload schema';
commit;
