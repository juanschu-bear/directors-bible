-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129020001_m2_world_library
alter table public.assets alter column project_id drop not null;
alter table public.assets add column name_i18n jsonb not null default '{}', add column description_i18n jsonb not null default '{}', add column used_in_shots integer[] not null default '{}', add column seed_key text, add column deleted_at timestamptz;
create unique index assets_seed_identity on public.assets(user_id,seed_key);
alter table public.asset_views add column deleted_at timestamptz, add constraint asset_views_id_owner unique(id,user_id);
create table public.project_assets (
 user_id uuid not null default auth.uid() references auth.users on delete cascade, project_id uuid not null, asset_id uuid not null,
 primary key(project_id,asset_id), foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 foreign key(asset_id,user_id) references public.assets(id,user_id) on delete cascade
);
insert into public.project_assets select user_id,project_id,id from public.assets where project_id is not null;
create table public.shot_references (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 shot_id uuid not null, asset_view_id uuid, position integer not null check(position>=0), original_label text not null,
 unique(shot_id,position), foreign key(shot_id,user_id) references public.shots(id,user_id) on delete cascade,
 foreign key(asset_view_id,user_id) references public.asset_views(id,user_id) on delete set null(asset_view_id)
);
do $$ declare t text; begin
 foreach t in array array['project_assets','shot_references'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy own_rows on public.%I for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()))',t);
 execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 execute format('revoke all on public.%I from anon',t);
 end loop;
end $$;
create function public.initialize_asset() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.project_id is not null then insert into public.project_assets(user_id,project_id,asset_id) values(new.user_id,new.project_id,new.id) on conflict do nothing; end if;
 if new.kind='character' then
 insert into public.asset_views(user_id,asset_id,view) select new.user_id,new.id,v from unnest(array['front','side','back','full body','face close-up']) v on conflict do nothing;
 end if; return new;
end $$;
create trigger asset_initialize after insert on public.assets for each row execute function public.initialize_asset();
insert into public.asset_views(user_id,asset_id,view) select a.user_id,a.id,v from public.assets a cross join unnest(array['front','side','back','full body','face close-up']) v where a.kind='character' on conflict do nothing;
create function public.set_view_from_try(p_view uuid,p_try uuid) returns public.asset_views language plpgsql security invoker set search_path='' as $$
declare t public.tries; v public.asset_views;
begin
 select * into strict t from public.tries where id=p_try and user_id=auth.uid() and kind='still';
 update public.asset_views set image=t.file_path,deleted_at=null where id=p_view and user_id=auth.uid() returning * into strict v;
 update public.assets set still_status='pruefung' where id=v.asset_id;
 return v;
end $$;
revoke all on function public.set_view_from_try(uuid,uuid) from public,anon;
grant execute on function public.set_view_from_try(uuid,uuid) to authenticated;
