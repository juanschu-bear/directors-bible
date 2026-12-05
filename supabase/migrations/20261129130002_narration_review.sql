-- Supabase project directors-bible (hlhxsuvtfyctyjdcyvaw); run narration lines review / 20261129130002
create function public.narration_review_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.text is distinct from old.text or new.speaker_asset_id is distinct from old.speaker_asset_id then
 if exists(select 1 from public.production_jobs where narration_line_id=old.id and status in ('queued','submitting','polling','checking')) then raise exception 'narration_running';end if;
 update public.tries set decision='pending' where narration_line_id=old.id and decision='approved';
 update public.production_jobs set status='needs_juan',error='narration_changed' where narration_line_id=old.id and status='quoted';
 end if;new.updated_at=now();return new;
end $$;
create trigger narration_review before update on public.narration_lines for each row execute function public.narration_review_guard();
create function public.narration_approval_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.kind='narration' and new.decision='approved' and not exists(select 1 from public.narration_lines where id=new.narration_line_id and text=new.prompt_used) then raise exception 'narration_text_changed';end if;return new;
end $$;
create trigger narration_approval before insert or update of decision on public.tries for each row execute function public.narration_approval_guard();
