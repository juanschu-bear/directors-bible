-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129050001_m2_supervisor
alter table public.tries add column check_status text not null default 'pending' check(check_status in ('pending','running','complete','failed')),
 add column check_details jsonb;
create table public.supervisor_runs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 try_id uuid not null references public.tries on delete cascade, status text not null default 'pending',
 result jsonb, details jsonb, error text, workflow_id text, created_at timestamptz not null default now(), completed_at timestamptz
);
alter table public.supervisor_runs enable row level security;
create policy own_checks on public.supervisor_runs for select to authenticated using(user_id=auth.uid());
grant select on public.supervisor_runs to authenticated;
revoke all on public.supervisor_runs from anon;
create unique index one_active_check on public.supervisor_runs(try_id) where status in ('pending','running');
-- Clip review state is separate to preserve existing frontend's four clipStatus values.
alter table public.shots add column clip_review_state text check(clip_review_state in ('pruefung','korrigieren'));
create function public.finish_supervisor(p_run uuid,p_result jsonb,p_details jsonb) returns void
language plpgsql security definer set search_path='' as $$
declare r public.supervisor_runs; t public.tries; s text;
begin
 select * into strict r from public.supervisor_runs where id=p_run for update;
 if r.status='complete' then return; end if;
 select * into strict t from public.tries where id=r.try_id and user_id=r.user_id;
 s:=case when p_result->>'verdict'='pass' then 'pruefung' else 'korrigieren' end;
 update public.supervisor_runs set status='complete',result=p_result,details=p_details,completed_at=now() where id=p_run;
 update public.tries set supervisor_result=p_result,check_details=p_details,check_status='complete' where id=t.id;
 -- An old recheck must not change the status of a newer selected try.
 if not exists(select 1 from public.tries n where n.user_id=t.user_id and n.kind=t.kind and n.created_at>t.created_at and (n.shot_id=t.shot_id or n.asset_view_id=t.asset_view_id or n.block_id=t.block_id)) then
  if t.shot_id is not null and t.kind='still' then update public.shots set "stillStatus"=s,needs_recheck=false where id=t.shot_id;
  elsif t.shot_id is not null then update public.shots set "clipStatus"='pruefung',clip_review_state=s where id=t.shot_id;
  elsif t.asset_id is not null then update public.assets set still_status=s where id=t.asset_id;
  else update public.video_blocks set status=s where id=t.block_id; end if;
 end if;
end $$;
revoke all on function public.finish_supervisor(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.finish_supervisor(uuid,jsonb,jsonb) to service_role;
