-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129070002_m2_video_invalidation_exports
create function public.invalidate_block_clips() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if old.shot_from is distinct from new.shot_from or old.shot_to is distinct from new.shot_to or old.cut_plan is distinct from new.cut_plan or old.archived_at is distinct from new.archived_at then
 update public.tries set decision='pending' where block_id=new.id and decision='approved';new.status:='draft';end if;return new;
end $$;
revoke all on function public.invalidate_block_clips() from public,anon,authenticated;
create trigger block_plan_changed before update on public.video_blocks for each row execute function public.invalidate_block_clips();
update storage.buckets set allowed_mime_types=array['image/png','image/jpeg','image/webp','video/mp4','video/quicktime','video/webm','text/csv','application/zip','application/pdf','text/plain','application/json','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] where id='production-media';
