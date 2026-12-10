-- Favorites identity is an independent, hashed browser possession token, never an email lookup.
create table public.gallery_favorite_lists (
  id uuid primary key default gen_random_uuid(),
  gallery_id uuid not null references public.client_galleries(id) on delete cascade,
  owner_hash text not null check (owner_hash ~ '^[a-f0-9]{64}$'),
  name text not null check (length(btrim(name)) between 1 and 120),
  email text not null default '' check (length(email) <= 254),
  status text not null default 'draft' check (status in ('draft','submitted','reviewed')),
  locked boolean not null default false,
  submitted_at timestamptz, reviewed_at timestamptz,
  revision integer not null default 0 check (revision >= 0),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(gallery_id,id)
);
create index gallery_favorite_owner_idx on public.gallery_favorite_lists(gallery_id,owner_hash);
create table public.gallery_favorite_items (
  gallery_id uuid not null, list_id uuid not null, photo_id uuid not null,
  note text not null default '' check (length(note) <= 2000), created_at timestamptz not null default now(),
  primary key(list_id,photo_id),
  foreign key(gallery_id,list_id) references public.gallery_favorite_lists(gallery_id,id) on delete cascade,
  foreign key(gallery_id,photo_id) references public.gallery_photos(gallery_id,id) on delete cascade
);
create index gallery_favorite_photo_idx on public.gallery_favorite_items(gallery_id,photo_id);
alter table public.gallery_favorite_lists enable row level security;
alter table public.gallery_favorite_lists force row level security;
alter table public.gallery_favorite_items enable row level security;
alter table public.gallery_favorite_items force row level security;
revoke all on public.gallery_favorite_lists, public.gallery_favorite_items from public,anon,authenticated;
grant all on public.gallery_favorite_lists, public.gallery_favorite_items to service_role;

-- Lock order is gallery, list, photo. Every mutation re-evaluates current policy under lock.
create function public.gallery_proofing_policy(p_gallery uuid, p_admin boolean default false)
returns jsonb language plpgsql security definer set search_path=public as $$
declare g client_galleries;
begin
  select * into g from client_galleries where id=p_gallery for update;
  if not found then raise sqlstate 'PT404' using message='Gallery unavailable.'; end if;
  if p_admin then
    if g.status in ('archived','deleted') then raise sqlstate 'PT409' using message='Restore the gallery before changing selections.'; end if;
    return g.proofing;
  end if;
  if g.status <> 'published' or (g.expires_at is not null and g.expires_at<=clock_timestamp()) then
    raise sqlstate 'PT404' using message='Gallery unavailable.';
  end if;
  if not coalesce((g.proofing->>'favorites_enabled')::boolean,true) then
    raise sqlstate 'PT403' using message='Favorites are disabled.';
  end if;
  if coalesce((g.proofing->>'enabled')::boolean,false) and nullif(g.proofing->>'deadline','')::timestamptz<=clock_timestamp() then
    raise sqlstate 'PT409' using message='The selection deadline has passed.';
  end if;
  return g.proofing;
end $$;
create function public.gallery_favorite_create(p_gallery uuid,p_owner text,p_name text,p_email text default '')
returns uuid language plpgsql security definer set search_path=public as $$
declare new_id uuid;
begin
  perform gallery_proofing_policy(p_gallery);
  if p_owner is null or p_owner !~ '^[a-f0-9]{64}$' then raise sqlstate 'PT400' using message='Invalid owner.'; end if;
  if length(btrim(p_name)) not between 1 and 120 or p_name is null or length(p_email)>254 then
    raise sqlstate 'PT400' using message='Invalid list name or email.';
  end if;
  if (select count(*) from gallery_favorite_lists where gallery_id=p_gallery and owner_hash=p_owner)>=20 then
    raise sqlstate 'PT429' using message='You can create up to 20 favorite lists per gallery.';
  end if;
  insert into gallery_favorite_lists(gallery_id,owner_hash,name,email) values(p_gallery,p_owner,btrim(p_name),coalesce(p_email,'')) returning id into new_id;
  return new_id;
end $$;
create function public.gallery_favorite_validate(p_gallery uuid,p_list uuid,p_policy jsonb,p_submit boolean)
returns void language plpgsql security definer set search_path=public as $$
declare selected integer; mode text; lim integer;
begin
  select count(*) into selected from gallery_favorite_items where list_id=p_list;
  if p_submit and selected=0 then raise sqlstate 'PT422' using message='Select at least one photograph before submitting.'; end if;
  if p_submit and exists (
    select 1 from gallery_favorite_items i join gallery_photos p on p.id=i.photo_id and p.gallery_id=i.gallery_id
    where i.list_id=p_list and (p.hidden or p.status<>'ready')
  ) then raise sqlstate 'PT409' using message='Remove unavailable photographs before submitting.'; end if;
  if selected>10000 then raise sqlstate 'PT422' using message='A favorite list supports up to 10000 photographs.'; end if;
  if not coalesce((p_policy->>'enabled')::boolean,false) then return; end if;
  mode:=coalesce(p_policy->>'selection_mode','unlimited'); lim:=(p_policy->>'selection_limit')::integer;
  if mode in ('maximum','exact') and (lim is null or lim<1) then raise sqlstate 'PT409' using message='The selection limit is not configured.'; end if;
  if mode in ('maximum','exact') and selected>lim then raise sqlstate 'PT422' using message='The selection limit has been reached.'; end if;
  if p_submit and mode='exact' and selected<>lim then raise sqlstate 'PT422' using message='Select the exact required number of photographs.'; end if;
end $$;
create function public.gallery_favorite_edit(p_gallery uuid,p_list uuid,p_input jsonb,p_policy jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare action text:=p_input->>'action'; photo uuid:=(p_input->>'photo_id')::uuid; changed integer:=0;
begin
  if action='rename' then
    if p_input->>'name' is null or length(btrim(p_input->>'name')) not between 1 and 120 then raise sqlstate 'PT400' using message='Invalid list name.'; end if;
    update gallery_favorite_lists set name=btrim(p_input->>'name') where id=p_list;
  elsif action='remove_photo' then
    delete from gallery_favorite_items where gallery_id=p_gallery and list_id=p_list and photo_id=photo;
    get diagnostics changed = row_count;
    if changed>0 then insert into gallery_activity(gallery_id,event,details) values(p_gallery,'favorite_removed',jsonb_build_object('list_id',p_list,'photo_id',photo)); end if;
  elsif action in ('set_photo','set_note') then
    perform 1 from gallery_photos where id=photo and gallery_id=p_gallery and status='ready' and not hidden for share;
    if not found then raise sqlstate 'PT404' using message='Photo unavailable.'; end if;
    if action='set_photo' then
      insert into gallery_favorite_items(gallery_id,list_id,photo_id) values(p_gallery,p_list,photo) on conflict do nothing;
      get diagnostics changed = row_count;
      if changed>0 then insert into gallery_activity(gallery_id,event,details) values(p_gallery,'favorite_added',jsonb_build_object('list_id',p_list,'photo_id',photo)); end if;
      perform gallery_favorite_validate(p_gallery,p_list,p_policy,false);
    else
      if not coalesce((p_policy->>'notes_enabled')::boolean,true) then raise sqlstate 'PT403' using message='Photo notes are disabled.'; end if;
      if p_input->>'note' is null or length(p_input->>'note')>2000 then raise sqlstate 'PT400' using message='Invalid photo note.'; end if;
      update gallery_favorite_items set note=p_input->>'note' where gallery_id=p_gallery and list_id=p_list and photo_id=photo;
      if not found then raise sqlstate 'PT404' using message='Select the photograph before adding a note.'; end if;
    end if;
  else raise sqlstate 'PT400' using message='Invalid favorites action.';
  end if;
end $$;
create function public.gallery_favorite_change(p_gallery uuid,p_list uuid,p_owner text,p_input jsonb)
returns void language plpgsql security definer set search_path=public as $$
declare policy jsonb; l gallery_favorite_lists; action text:=p_input->>'action';
begin
  policy:=gallery_proofing_policy(p_gallery);
  select * into l from gallery_favorite_lists where id=p_list and gallery_id=p_gallery and owner_hash=p_owner for update;
  if not found then raise sqlstate 'PT404' using message='Favorite list not found.'; end if;
  if (p_input->>'expected_revision')::integer is distinct from l.revision then raise sqlstate 'PT409' using message='This list changed. Refresh it before trying again.'; end if;
  if l.locked or (l.status<>'draft' and not coalesce((policy->>'allow_changes_after_submission')::boolean,false)) then
    raise sqlstate 'PT409' using message='This list is locked. Ask the photographer to reopen it.';
  end if;
  if action='submit' then
    perform gallery_favorite_validate(p_gallery,p_list,policy,true);
    update gallery_favorite_lists set status='submitted',submitted_at=clock_timestamp(),reviewed_at=null where id=p_list;
  else
    perform gallery_favorite_edit(p_gallery,p_list,p_input,policy);
    update gallery_favorite_lists set status='draft',submitted_at=null,reviewed_at=null where id=p_list;
  end if;
  update gallery_favorite_lists set revision=revision+1,updated_at=clock_timestamp() where id=p_list;
  if action='submit' then insert into gallery_activity(gallery_id,event,details) values(p_gallery,'favorites_submitted',jsonb_build_object('list_id',p_list)); end if;
end $$;
create function public.gallery_favorite_set(p_gallery uuid,p_list uuid,p_name text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare s gallery_sets;
begin
  if p_name is null or length(btrim(p_name)) not between 1 and 120 then raise sqlstate 'PT400' using message='Invalid set name.'; end if;
  if not exists(select 1 from gallery_favorite_items where list_id=p_list) then raise sqlstate 'PT422' using message='The favorite list is empty.'; end if;
  insert into gallery_sets(gallery_id,name,sort_order) values(p_gallery,btrim(p_name),(select coalesce(max(sort_order),-1)+1 from gallery_sets where gallery_id=p_gallery)) returning * into s;
  insert into gallery_photo_sets(gallery_id,set_id,photo_id,sort_order)
    select p_gallery,s.id,i.photo_id,row_number() over(order by p.sort_order,p.id)-1
    from gallery_favorite_items i join gallery_photos p on p.id=i.photo_id and p.gallery_id=i.gallery_id where i.list_id=p_list and i.gallery_id=p_gallery;
  return to_jsonb(s);
end $$;
create function public.gallery_favorite_admin(p_gallery uuid,p_list uuid,p_input jsonb)
returns jsonb language plpgsql security definer set search_path=public as $$
declare l gallery_favorite_lists; action text:=p_input->>'action'; result jsonb;
begin
  perform gallery_proofing_policy(p_gallery,true);
  select * into l from gallery_favorite_lists where id=p_list and gallery_id=p_gallery for update;
  if not found then raise sqlstate 'PT404' using message='Favorite list not found.'; end if;
  if (p_input->>'expected_revision')::integer is distinct from l.revision then raise sqlstate 'PT409' using message='This list changed. Refresh it before trying again.'; end if;
  if action='reviewed' then
    if l.status='draft' then raise sqlstate 'PT409' using message='Only submitted lists can be reviewed.'; end if;
    update gallery_favorite_lists set status='reviewed',reviewed_at=clock_timestamp() where id=p_list;
  elsif action='lock' then update gallery_favorite_lists set locked=true where id=p_list;
  elsif action='reopen' then update gallery_favorite_lists set locked=false,status='draft',submitted_at=null,reviewed_at=null where id=p_list;
  elsif action='create_set' then result:=gallery_favorite_set(p_gallery,p_list,p_input->>'name');
  else raise sqlstate 'PT400' using message='Invalid favorites action.';
  end if;
  update gallery_favorite_lists set revision=revision+1,updated_at=clock_timestamp() where id=p_list;
  insert into gallery_activity(gallery_id,event,details) values(p_gallery,'favorites_'||action,jsonb_build_object('list_id',p_list));
  return result;
end $$;
-- Internal helpers are also service-only: no authenticated/anonymous caller can bypass HTTP access checks.
revoke all on function public.gallery_proofing_policy(uuid,boolean),public.gallery_favorite_create(uuid,text,text,text),public.gallery_favorite_validate(uuid,uuid,jsonb,boolean),public.gallery_favorite_edit(uuid,uuid,jsonb,jsonb),public.gallery_favorite_change(uuid,uuid,text,jsonb),public.gallery_favorite_set(uuid,uuid,text),public.gallery_favorite_admin(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.gallery_proofing_policy(uuid,boolean),public.gallery_favorite_create(uuid,text,text,text),public.gallery_favorite_validate(uuid,uuid,jsonb,boolean),public.gallery_favorite_edit(uuid,uuid,jsonb,jsonb),public.gallery_favorite_change(uuid,uuid,text,jsonb),public.gallery_favorite_set(uuid,uuid,text),public.gallery_favorite_admin(uuid,uuid,jsonb) to service_role;
