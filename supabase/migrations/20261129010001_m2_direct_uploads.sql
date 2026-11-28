-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129010001_m2_direct_uploads
-- Block identity is introduced for clip uploads; section 7 adds editing/planning operations.
create table public.video_blocks (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null, position integer not null check(position > 0), shot_from integer not null, shot_to integer not null,
 prompt text not null default '', status text not null default 'draft', created_at timestamptz not null default now(),
 unique(id,user_id), unique(project_id,position) deferrable initially deferred,
 check(shot_from > 0 and shot_to >= shot_from), foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade
);
alter table public.video_blocks enable row level security;
create policy own_blocks on public.video_blocks for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,insert,update,delete on public.video_blocks to authenticated;
revoke all on public.video_blocks from anon;
alter table public.tries add column block_id uuid, add column thumbnail_path text;
alter table public.tries drop constraint tries_check;
alter table public.tries add constraint tries_one_target check(num_nonnulls(shot_id,asset_id,block_id)=1);
alter table public.tries add constraint tries_block_owner foreign key(block_id,user_id) references public.video_blocks(id,user_id) on delete cascade;
alter table public.tries add constraint tries_thumbnail_owner check(thumbnail_path is null or split_part(thumbnail_path,'/',1)=user_id::text);
create table public.upload_intents (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 shot_id uuid, asset_view_id uuid, block_id uuid, kind text not null check(kind in ('still','clip')),
 path text not null unique, content_type text not null, byte_size bigint not null check(byte_size > 0), try_id uuid references public.tries on delete set null,
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '24 hours',
 check(num_nonnulls(shot_id,asset_view_id,block_id)=1), check(kind='clip' or block_id is null), check(kind='still' or asset_view_id is null),
 check(split_part(path,'/',1)=user_id::text),
 foreign key(shot_id,user_id) references public.shots(id,user_id) on delete cascade,
 foreign key(block_id,user_id) references public.video_blocks(id,user_id) on delete cascade,
 foreign key(asset_view_id) references public.asset_views(id) on delete cascade
);
alter table public.upload_intents enable row level security;
create policy own_intents on public.upload_intents for select to authenticated using(user_id=(select auth.uid()));
grant select on public.upload_intents to authenticated;
revoke all on public.upload_intents from anon;
revoke insert,update,delete on public.upload_intents from authenticated;
create index upload_intents_expiry on public.upload_intents(expires_at) where try_id is null;
update storage.buckets set file_size_limit=524288000,allowed_mime_types=array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime','video/webm'] where id='production-media';
create function public.complete_upload(p_id uuid,p_user uuid,p_thumbnail text default null) returns public.tries
language plpgsql security invoker set search_path='' as $$
declare i public.upload_intents; t public.tries; a uuid; original_prompt text;
begin
 select * into strict i from public.upload_intents where id=p_id and user_id=p_user for update;
 if i.try_id is not null then select * into strict t from public.tries where id=i.try_id; return t; end if;
 if i.expires_at < now() then raise exception 'upload expired'; end if;
 if not exists(select 1 from storage.objects where bucket_id='production-media' and name=i.path) then raise exception 'missing upload'; end if;
 if i.shot_id is not null then
  select prompt into strict original_prompt from public.shots where id=i.shot_id and user_id=p_user for update;
  if i.kind='still' then update public.shots set "stillStatus"='pruefung',needs_recheck=false where id=i.shot_id;
  else update public.shots set "clipStatus"='pruefung' where id=i.shot_id; end if;
 elsif i.asset_view_id is not null then
  select v.asset_id,x.prompt into strict a,original_prompt from public.asset_views v join public.assets x on x.id=v.asset_id where v.id=i.asset_view_id and v.user_id=p_user for update of v,x;
  update public.asset_views set image=i.path where id=i.asset_view_id;
  update public.assets set still_status='pruefung' where id=a;
 else
  select prompt into strict original_prompt from public.video_blocks where id=i.block_id and user_id=p_user for update;
  update public.video_blocks set status='pruefung' where id=i.block_id;
 end if;
 insert into public.tries(user_id,shot_id,asset_id,asset_view_id,block_id,kind,prompt_used,file_path,thumbnail_path,source,decision)
 values(p_user,i.shot_id,a,i.asset_view_id,i.block_id,i.kind,original_prompt,i.path,p_thumbnail,'manual','pending') returning * into t;
 update public.upload_intents set try_id=t.id where id=i.id;
 return t;
end $$;
revoke all on function public.complete_upload(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.complete_upload(uuid,uuid,text) to service_role;
