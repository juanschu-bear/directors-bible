-- Supabase project directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: narration lines / 20261129130001
create table public.narration_lines (
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null,position integer not null check(position>0),shot_from integer not null check(shot_from>0),shot_to integer not null check(shot_to>=shot_from),
 text text not null check(length(trim(text))>0),speaker_asset_id uuid,created_at timestamptz not null default now(),updated_at timestamptz not null default now(),
 unique(id,user_id),unique(project_id,position) deferrable initially deferred,
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 foreign key(speaker_asset_id,user_id) references public.assets(id,user_id)
);
alter table public.narration_lines enable row level security;
create policy own_rows on public.narration_lines for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
grant select,insert,update,delete on public.narration_lines to authenticated;
revoke all on public.narration_lines from anon;
alter table public.tries add column narration_line_id uuid;
alter table public.tries add foreign key(narration_line_id,user_id) references public.narration_lines(id,user_id) on delete cascade;
alter table public.tries drop constraint tries_kind_check;
alter table public.tries add check(kind in ('still','clip','voice','narration'));
alter table public.tries drop constraint tries_one_target;
alter table public.tries add constraint tries_one_target check(num_nonnulls(shot_id,asset_id,block_id,narration_line_id)=1);
alter table public.tries add check((kind='narration')=(narration_line_id is not null));
create unique index one_approved_narration_try on public.tries(narration_line_id) where decision='approved' and narration_line_id is not null;
alter table public.production_jobs add column narration_line_id uuid;
alter table public.production_jobs add foreign key(narration_line_id,user_id) references public.narration_lines(id,user_id) on delete cascade;
alter table public.production_jobs drop constraint production_jobs_kind_check;
alter table public.production_jobs add check(kind in ('image','clip','voice','narration'));
do $$ declare c text;begin
 for c in select conname from pg_constraint where conrelid='public.production_jobs'::regclass and contype='c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop execute format('alter table public.production_jobs drop constraint %I',c);end loop;
end $$;
alter table public.production_jobs add check(num_nonnulls(shot_id,asset_view_id,block_id,narration_line_id)=1);
alter table public.production_jobs add check((kind='narration')=(narration_line_id is not null));
alter table public.production_jobs add check(kind<>'narration' or max_attempts=1);
create function public.save_narration(p_project uuid,p_lines jsonb) returns setof public.narration_lines language plpgsql security invoker set search_path='' as $$
declare item jsonb;n public.narration_lines;used uuid[]='{}';pos integer=0;begin
 perform 1 from public.projects where id=p_project and user_id=auth.uid() for update;if not found then raise exception 'project_not_found';end if;
 if jsonb_typeof(p_lines)<>'array' or jsonb_array_length(p_lines)>200 then raise exception 'invalid_lines';end if;
 if exists(select 1 from public.production_jobs where project_id=p_project and kind='narration' and status in ('queued','submitting','polling','checking')) then raise exception 'narration_running';end if;
 for item in select value from jsonb_array_elements(p_lines) loop
 pos=pos+1;n=null;
 if item->>'id' is not null then select * into strict n from public.narration_lines where id=(item->>'id')::uuid and project_id=p_project;
 else select * into n from public.narration_lines where project_id=p_project and text=item->>'text' and not(id=any(used)) order by position limit 1;
 end if;
 if n.id=any(used) then raise exception 'duplicate_line';end if;
 if not exists(select 1 from public.shots where project_id=p_project and no=(item->>'shotFrom')::int and archived_at is null) or not exists(select 1 from public.shots where project_id=p_project and no=(item->>'shotTo')::int and archived_at is null) then raise exception 'shot_range_missing';end if;
 if n.id is null then
 insert into public.narration_lines(project_id,user_id,position,shot_from,shot_to,text,speaker_asset_id) values(p_project,auth.uid(),pos,(item->>'shotFrom')::int,(item->>'shotTo')::int,item->>'text',(item->>'speakerId')::uuid) returning * into n;
 else
 if n.text is distinct from item->>'text' or n.speaker_asset_id is distinct from (item->>'speakerId')::uuid then
 update public.tries set decision='pending' where narration_line_id=n.id and decision='approved';
 update public.production_jobs set status='needs_juan',error='narration_changed' where narration_line_id=n.id and status='quoted';
 end if;
 update public.narration_lines set position=pos,shot_from=(item->>'shotFrom')::int,shot_to=(item->>'shotTo')::int,text=item->>'text',speaker_asset_id=(item->>'speakerId')::uuid,updated_at=now() where id=n.id;
 end if;used=array_append(used,n.id);
 end loop;
 delete from public.narration_lines where project_id=p_project and not(id=any(used));
 return query select * from public.narration_lines where project_id=p_project order by position;
end $$;
revoke all on function public.save_narration(uuid,jsonb) from public,anon;
grant execute on function public.save_narration(uuid,jsonb) to authenticated;
create or replace function public.decide_try(p_try uuid,p_decision text) returns public.tries language plpgsql security invoker set search_path='' as $$
declare t public.tries;
begin
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision';end if;
 select * into strict t from public.tries where id=p_try and user_id=auth.uid() for update;
 perform 1 from public.projects where id in (select project_id from public.shots where id=t.shot_id union select project_id from public.video_blocks where id=t.block_id union select project_id from public.narration_lines where id=t.narration_line_id) for update;
 if p_decision='approved' then
 update public.tries set decision='pending' where id<>t.id and kind=t.kind and decision='approved' and (shot_id=t.shot_id or block_id=t.block_id or asset_view_id=t.asset_view_id or narration_line_id=t.narration_line_id);
 end if;
 update public.tries set decision=p_decision where id=t.id returning * into t;
 if t.shot_id is not null and t.kind='still' then update public.shots set "stillStatus"=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.shot_id;
 elsif t.shot_id is not null and t.kind='clip' then update public.shots set "clipStatus"=case when p_decision='approved' then 'frei' else 'pruefung' end,clip_review_state=case when p_decision='approved' then null else 'korrigieren' end where id=t.shot_id;
 elsif t.asset_id is not null then update public.assets set still_status=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.asset_id; if p_decision='approved' then update public.asset_views set image=t.file_path where id=t.asset_view_id;end if;
 elsif t.block_id is not null then update public.video_blocks set status=case when p_decision='approved' then 'approved' else 'korrigieren' end where id=t.block_id;end if;
 return t;
end $$;
