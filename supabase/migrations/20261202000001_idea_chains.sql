-- Supabase project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run name: 20261202000001_idea_chains
-- The run in one go ("Komplett ausarbeiten") moves to the server, so it keeps writing with the laptop closed.
-- 1. idea_chains: 1 row per project that says where the run stands. Read by its owner; written by the server only.
-- 2. approve_stage_core: the approval exactly as before, with the user handed in, so the server can approve a step for its owner.
--    approve_stage(p_id) stays what the surface calls and now only passes the signed-in user on.

create table if not exists public.idea_chains(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 project_id uuid not null unique references public.projects(id) on delete cascade,
 idea jsonb,
 status text not null default 'running' check(status in ('running','stopped','needs','failed','written')),
 at_stage integer check(at_stage between 1 and 8),
 stop_requested boolean not null default false,
 error text,
 workflow_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
alter table public.idea_chains enable row level security;
drop policy if exists idea_chains_read on public.idea_chains;
create policy idea_chains_read on public.idea_chains for select to authenticated using (user_id=(select auth.uid()));
revoke all on public.idea_chains from anon,authenticated;
grant select on public.idea_chains to authenticated;

create or replace function public.approve_stage_core(p_id uuid,p_user uuid) returns public.stage_runs language plpgsql security invoker set search_path='' as $$
declare r public.stage_runs; item jsonb; a uuid; seq integer:=0; sheet jsonb; v jsonb;
begin
 if auth.uid() is not null and auth.uid()<>p_user then raise exception 'forbidden';end if;
 select * into strict r from public.stage_runs where id=p_id and user_id=p_user;
 perform 1 from public.projects where id=r.project_id and archived_at is null for update;
 if not found then raise exception 'project is archived';end if;
 select * into strict r from public.stage_runs where id=p_id for update;
 if r.status='approved' then return r;end if;
 if r.status<>'draft' or r.output is null then raise exception 'stage is not ready';end if;
 if exists(select 1 from unnest(r.parent_run_ids) p where not exists(select 1 from public.stage_runs x where x.id=p and x.project_id=r.project_id and x.status='approved')) then raise exception 'upstream stage changed';end if;
 update public.stage_runs set status='outdated' where project_id=r.project_id and stage>=r.stage and id<>r.id and status in ('approved','draft');
 if r.stage in (4,5) then
  for item in select value from jsonb_array_elements(r.output->'assets') loop
   insert into public.assets(user_id,project_id,kind,name,description,prompt,name_i18n,seed_key)
   values(r.user_id,null,item->>'kind',item->>'name',coalesce(item->>'description',''),item->>'prompt',coalesce(item->'name_i18n','{}'), 'stage:'||r.id::text||':'||seq)
   on conflict(user_id,seed_key) do update set description=excluded.description,prompt=excluded.prompt returning id into a;
   insert into public.project_assets(user_id,project_id,asset_id) values(r.user_id,r.project_id,a) on conflict do nothing;
   seq:=seq+1;
  end loop;
  seq:=0;
  for item in select value from jsonb_array_elements(r.output->'rules') loop
   insert into public.rule_proposals(user_id,project_id,source_stage,source_run_id,source_index,name,category,severity,prompt_text,check_text,applies_to,name_i18n,category_i18n)
   values(r.user_id,r.project_id,r.stage,r.id,seq,item->>'name',item->>'category',item->>'severity',item->>'prompt_text',item->>'check_text',item->'applies_to',coalesce(item->'name_i18n','{}'),coalesce(item->'category_i18n','{}')) on conflict(source_run_id,source_index) do nothing;
   seq:=seq+1;
  end loop;
 elsif r.stage=6 then
  for sheet in select value from jsonb_array_elements(r.output->'sheets') loop
   if not exists(select 1 from public.project_assets where project_id=r.project_id and asset_id=(sheet->>'assetId')::uuid) then raise exception 'unknown sheet asset';end if;
   for v in select value from jsonb_array_elements(sheet->'views') loop
    insert into public.asset_views(user_id,asset_id,view,prompt) values(r.user_id,(sheet->>'assetId')::uuid,v->>'view',v->>'prompt')
    on conflict(asset_id,view) do update set prompt=excluded.prompt,deleted_at=null;
   end loop;
  end loop;
 elsif r.stage=8 then
  update public.shots set archived_at=now() where project_id=r.project_id;
  for item in select value from jsonb_array_elements(r.output->'shots') loop
   insert into public.shots(user_id,project_id,no,act,"actName","actSub","desc",action,size,angle,move,dur,purpose,prompt,attach,vo)
   values(r.user_id,r.project_id,(item->>'no')::integer,(item->>'act')::integer,item->>'actName',item->>'actSub',item->>'desc',item->>'action',item->>'size',item->>'angle',item->>'move',(item->>'dur')::numeric,item->>'purpose',item->>'prompt',item->>'attach',item->>'vo')
   on conflict(project_id,no) do update set act=excluded.act,"actName"=excluded."actName","actSub"=excluded."actSub","desc"=excluded."desc",action=excluded.action,size=excluded.size,angle=excluded.angle,move=excluded.move,dur=excluded.dur,purpose=excluded.purpose,prompt=excluded.prompt,attach=excluded.attach,vo=excluded.vo,archived_at=null,needs_recheck=true returning id into a;
   if item ? 'references' then
    delete from public.shot_references where shot_id=a;
    seq:=0;
    for v in select value from jsonb_array_elements(item->'references') loop
     insert into public.shot_references(user_id,shot_id,asset_view_id,position,original_label) values(r.user_id,a,(v->>'viewId')::uuid,seq,v->>'label');
     seq:=seq+1;
    end loop;
   end if;
  end loop;
 end if;
 update public.stage_runs set status='approved',approved_at=now() where id=r.id returning * into r;return r;
end $$;
revoke all on function public.approve_stage_core(uuid,uuid) from public,anon;
grant execute on function public.approve_stage_core(uuid,uuid) to authenticated,service_role;

create or replace function public.approve_stage(p_id uuid) returns public.stage_runs language sql security invoker set search_path='' as $$
 select public.approve_stage_core(p_id,(select auth.uid()));
$$;
revoke all on function public.approve_stage(uuid) from public,anon;
grant execute on function public.approve_stage(uuid) to authenticated;
