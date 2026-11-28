-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129040001_m2_writing_stages
alter table public.projects add column archived_at timestamptz;
alter table public.shots add column archived_at timestamptz;
alter table public.asset_views add column prompt text not null default '';
create table public.user_preferences (
 user_id uuid primary key references auth.users on delete cascade,active_project_id uuid,
 foreign key(active_project_id,user_id) references public.projects(id,user_id) on delete set null(active_project_id)
);
create table public.prompt_versions (
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references auth.users on delete cascade,
 slug text not null,name text not null,stage integer check(stage between 1 and 8),version integer not null check(version>0),text text not null,
 placeholders text[] not null default '{}',created_at timestamptz not null default now(),unique(user_id,slug,version),unique(id,user_id)
);
create table public.stage_runs (
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null,stage integer not null check(stage between 1 and 8),prompt_version_id uuid not null,
 parent_run_ids uuid[] not null default '{}',input jsonb not null,output jsonb,raw_text text not null default '',model text not null,
 status text not null default 'running' check(status in ('running','draft','approved','outdated','failed')),error text,usage jsonb,
 created_at timestamptz not null default now(),approved_at timestamptz,
 unique(id,user_id),foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 foreign key(prompt_version_id,user_id) references public.prompt_versions(id,user_id)
);
create unique index one_approved_stage on public.stage_runs(project_id,stage) where status='approved';
alter table public.rule_proposals add column source_index integer;
create unique index stage_proposal_identity on public.rule_proposals(source_run_id,source_index);
alter table public.rule_proposals add constraint proposal_run_owner foreign key(source_run_id,user_id) references public.stage_runs(id,user_id);
do $$declare t text;begin
 foreach t in array array['user_preferences','prompt_versions','stage_runs'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy own_rows on public.%I for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()))',t);
 execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 execute format('revoke all on public.%I from anon',t);
 end loop;
end $$;
-- Immutable prompt versions. A change creates a new version.
revoke update,delete on public.prompt_versions from authenticated;
create function public.new_prompt_version(p_slug text,p_name text,p_stage integer,p_text text,p_placeholders text[]) returns public.prompt_versions language plpgsql security invoker set search_path='' as $$
declare result public.prompt_versions;v integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_slug,0));
 select coalesce(max(version),0)+1 into v from public.prompt_versions where user_id=auth.uid() and slug=p_slug;
 insert into public.prompt_versions(user_id,slug,name,stage,version,text,placeholders) values(auth.uid(),p_slug,p_name,p_stage,v,p_text,p_placeholders) returning * into result;return result;
end $$;
create function public.reopen_stage(p_id uuid) returns public.stage_runs language plpgsql security invoker set search_path='' as $$
declare r public.stage_runs;
begin
 select * into strict r from public.stage_runs where id=p_id and user_id=auth.uid();
 perform 1 from public.projects where id=r.project_id for update;
 if r.status not in ('approved','draft','outdated') then raise exception 'stage cannot be reopened';end if;
 update public.stage_runs set status='outdated' where project_id=r.project_id and stage>r.stage and status in ('approved','draft');
 update public.stage_runs set status='draft',approved_at=null where id=r.id returning * into r;return r;
end $$;
create function public.approve_stage(p_id uuid) returns public.stage_runs language plpgsql security invoker set search_path='' as $$
declare r public.stage_runs; item jsonb; a uuid; seq integer:=0; sheet jsonb; v jsonb;
begin
 select * into strict r from public.stage_runs where id=p_id and user_id=auth.uid();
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
   on conflict(project_id,no) do update set act=excluded.act,"actName"=excluded."actName","actSub"=excluded."actSub","desc"=excluded."desc",action=excluded.action,size=excluded.size,angle=excluded.angle,move=excluded.move,dur=excluded.dur,purpose=excluded.purpose,prompt=excluded.prompt,attach=excluded.attach,vo=excluded.vo,archived_at=null,needs_recheck=true;
  end loop;
 end if;
 update public.stage_runs set status='approved',approved_at=now() where id=r.id returning * into r;return r;
end $$;
revoke all on function public.new_prompt_version(text,text,integer,text,text[]),public.reopen_stage(uuid),public.approve_stage(uuid) from public,anon;
grant execute on function public.new_prompt_version(text,text,integer,text,text[]),public.reopen_stage(uuid),public.approve_stage(uuid) to authenticated;
