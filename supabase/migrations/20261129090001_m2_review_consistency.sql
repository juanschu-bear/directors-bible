-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129090001_m2_review_consistency
alter table public.shots add column review_revision bigint not null default 0;
create function public.bump_review_revision() returns trigger language plpgsql set search_path='' as $$
begin if new.needs_recheck then new.review_revision:=old.review_revision+1;end if;return new;end $$;
create trigger review_revision_changed before update of needs_recheck on public.shots for each row execute function public.bump_review_revision();
create function public.reference_recheck() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if pg_trigger_depth()>1 then return coalesce(new,old);end if;
 if tg_table_name='shot_references' then
 update public.shots set needs_recheck=true where id in (new.shot_id,old.shot_id);
 else
 update public.shots set needs_recheck=true where id in (select shot_id from public.shot_references where asset_view_id=coalesce(new.id,old.id));
 end if;return coalesce(new,old);
end $$;
revoke all on function public.reference_recheck() from public,anon,authenticated;
create trigger shot_reference_changed after insert or update or delete on public.shot_references for each row execute function public.reference_recheck();
create trigger reference_image_changed after update of image,deleted_at on public.asset_views for each row execute function public.reference_recheck();
create unique index one_approved_shot_try on public.tries(shot_id,kind) where decision='approved' and shot_id is not null;
create unique index one_approved_view_try on public.tries(asset_view_id,kind) where decision='approved' and asset_view_id is not null;
create unique index one_approved_block_try on public.tries(block_id,kind) where decision='approved' and block_id is not null;
create or replace function public.finish_supervisor(p_run uuid,p_result jsonb,p_details jsonb) returns void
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
  if t.shot_id is not null and t.kind='still' then update public.shots set "stillStatus"=s,needs_recheck=false where id=t.shot_id and review_revision=coalesce((p_details->'shotRevisions'->>t.shot_id::text)::bigint,review_revision);
  elsif t.shot_id is not null then update public.shots set "clipStatus"='pruefung',clip_review_state=s where id=t.shot_id and review_revision=coalesce((p_details->'shotRevisions'->>t.shot_id::text)::bigint,review_revision);
  elsif t.asset_id is not null then update public.assets set still_status=s where id=t.asset_id;
  else update public.video_blocks set status=s where id=t.block_id; end if;
 end if;
end $$;
revoke all on function public.finish_supervisor(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.finish_supervisor(uuid,jsonb,jsonb) to service_role;
