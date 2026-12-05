-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129040003_unstaged_prompts
create or replace function public.new_prompt_version(p_slug text,p_name text,p_stage integer,p_text text,p_placeholders text[]) returns public.prompt_versions language plpgsql security invoker set search_path='' as $$
declare result public.prompt_versions;v integer;
begin
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||p_slug,0));
 select coalesce(max(version),0)+1 into v from public.prompt_versions where user_id=auth.uid() and slug=p_slug;
 insert into public.prompt_versions(user_id,slug,name,stage,version,text,placeholders) values(auth.uid(),p_slug,p_name,nullif(p_stage,0),v,p_text,p_placeholders) returning * into result;return result;
end $$;
