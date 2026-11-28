-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129070001_m2_video
alter table public.video_blocks add column cut_plan jsonb not null default '[]', add column reference_paths jsonb not null default '[]',add column model text,add column quality text not null default 'draft' check(quality in ('draft','final')),add column strategy text not null default 'combined' check(strategy in ('single','combined')),add column prompt_form text not null default 'continuous' check(prompt_form in ('continuous','timestamped')),add column generation_duration numeric,add column archived_at timestamptz;
create table public.media_exports(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,project_id uuid not null,kind text not null check(kind in ('final_cut','package')),status text not null default 'pending',file_path text,edl_path text,error text,workflow_id text,created_at timestamptz not null default now(),foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,check(file_path is null or split_part(file_path,'/',1)=user_id::text));
alter table public.media_exports enable row level security;
create policy own_exports on public.media_exports for select to authenticated using(user_id=auth.uid());
grant select on public.media_exports to authenticated;
revoke all on public.media_exports from anon;
create function public.edit_blocks(p_project uuid,p_operation text,p_ids uuid[],p_cut int default null) returns void language plpgsql security invoker set search_path='' as $$
declare b public.video_blocks;c public.video_blocks; ids uuid[];pos int:=0;x uuid;
begin
 perform 1 from public.projects where id=p_project and user_id=auth.uid() for update;if not found then raise exception 'not_found';end if;
 if p_operation='reorder' then
  select array_agg(id order by id) into ids from public.video_blocks where project_id=p_project and archived_at is null;
  if cardinality(p_ids)<>cardinality(ids) or (select array_agg(v order by v) from unnest(p_ids)v)<>ids then raise exception 'invalid_order';end if;
  foreach x in array p_ids loop pos:=pos+1;update public.video_blocks set position=pos where id=x;end loop;
 elsif p_operation='split' then
  select * into strict b from public.video_blocks where id=p_ids[1] and project_id=p_project and archived_at is null for update;
  if p_cut is null or p_cut<b.shot_from or p_cut>=b.shot_to then raise exception 'invalid_split';end if;
  update public.video_blocks set position=position+1 where project_id=p_project and position>b.position;
  update public.video_blocks set shot_to=p_cut,prompt='',cut_plan='[]',generation_duration=null,status='draft' where id=b.id;
  insert into public.video_blocks(user_id,project_id,position,shot_from,shot_to,model,quality,prompt_form) values(auth.uid(),p_project,b.position+1,p_cut+1,b.shot_to,b.model,b.quality,b.prompt_form);
 elsif p_operation='merge' then
  select * into strict b from public.video_blocks where id=p_ids[1] and project_id=p_project and archived_at is null for update;
  select * into strict c from public.video_blocks where id=p_ids[2] and project_id=p_project and archived_at is null for update;
  if c.shot_from<>b.shot_to+1 or c.position<>b.position+1 then raise exception 'not_adjacent';end if;
  -- Keep the old target and its clips as history, outside the active order.
  update public.video_blocks set archived_at=now(),position=(select max(position)+1 from public.video_blocks where project_id=p_project) where id=c.id;
  update public.video_blocks set shot_to=c.shot_to,prompt='',cut_plan='[]',generation_duration=null,status='draft' where id=b.id;
  update public.video_blocks set position=position-1 where project_id=p_project and archived_at is null and position>c.position;
 else raise exception 'invalid_operation';end if;
end $$;
revoke all on function public.edit_blocks(uuid,text,uuid[],int) from public,anon;
grant execute on function public.edit_blocks(uuid,text,uuid[],int) to authenticated;
create function public.decide_try(p_try uuid,p_decision text) returns public.tries language plpgsql security invoker set search_path='' as $$
declare t public.tries;
begin
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision';end if;
 select * into strict t from public.tries where id=p_try and user_id=auth.uid() for update;
 perform 1 from public.projects where id in (select project_id from public.shots where id=t.shot_id union select project_id from public.video_blocks where id=t.block_id) for update;
 if p_decision='approved' then
 update public.tries set decision='pending' where id<>t.id and kind=t.kind and decision='approved' and (shot_id=t.shot_id or block_id=t.block_id or asset_view_id=t.asset_view_id);
 end if;
 update public.tries set decision=p_decision where id=t.id returning * into t;
 if t.shot_id is not null and t.kind='still' then update public.shots set "stillStatus"=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.shot_id;
 elsif t.shot_id is not null then update public.shots set "clipStatus"=case when p_decision='approved' then 'frei' else 'pruefung' end,clip_review_state=case when p_decision='approved' then null else 'korrigieren' end where id=t.shot_id;
 elsif t.asset_id is not null then update public.assets set still_status=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.asset_id; if p_decision='approved' then update public.asset_views set image=t.file_path where id=t.asset_view_id;end if;
 else update public.video_blocks set status=case when p_decision='approved' then 'approved' else 'korrigieren' end where id=t.block_id;end if;
 return t;
end $$;
revoke all on function public.decide_try(uuid,text) from public,anon;
grant execute on function public.decide_try(uuid,text) to authenticated;
