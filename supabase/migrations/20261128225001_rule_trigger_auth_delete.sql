-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261128225001_rule_trigger_auth_delete
-- Auth deletes run as supabase_auth_admin, which has no access to application tables.
-- This narrow trigger derives the target from the changed row, never caller arguments.
create or replace function public.recheck_rule_stills() returns trigger language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := coalesce(new.user_id,old.user_id); target_id uuid := coalesce(new.project_id,old.project_id);
begin
 if pg_trigger_depth() > 1
   or not exists(select 1 from auth.users where id=owner_id)
   or not exists(select 1 from public.projects where id=target_id and user_id=owner_id)
 then return coalesce(new,old); end if;
 update public.shots set needs_recheck = true where project_id=target_id and user_id=owner_id;
 return coalesce(new,old);
end $$;
revoke all on function public.recheck_rule_stills() from public,anon,authenticated;
