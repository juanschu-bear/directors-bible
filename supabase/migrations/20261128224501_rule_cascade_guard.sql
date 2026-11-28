-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261128224501_rule_cascade_guard
-- Parent deletion already removes its shots; do not update tuples scheduled for cascade deletion.
create or replace function public.recheck_rule_stills() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 if pg_trigger_depth() > 1 then return coalesce(new,old); end if;
 update public.shots set needs_recheck = true where project_id = coalesce(new.project_id,old.project_id);
 return coalesce(new,old);
end $$;
