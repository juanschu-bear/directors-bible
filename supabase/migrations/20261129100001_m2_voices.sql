-- Project directors-bible (hlhxsuvtfyctyjdcyvaw); run m2_voices_20261129_100001
alter table public.assets add column voice_provider text, add column voice_id text, add column voice_name text, add column voice_preview_url text;
alter table public.shots add column speaker_asset_id uuid;
alter table public.shots add foreign key(speaker_asset_id,user_id) references public.assets(id,user_id);
alter table public.video_blocks add column resolution text;
alter table public.production_jobs add column audio_paths jsonb not null default '[]';
alter table public.production_jobs drop constraint production_jobs_kind_check;
alter table public.production_jobs add check(kind in ('image','clip','voice'));
alter table public.production_jobs add check(kind <> 'voice' or (shot_id is not null and max_attempts=1));
alter table public.tries drop constraint tries_kind_check;
alter table public.tries add check(kind in ('still','clip','voice'));
alter table public.tries add check(kind <> 'voice' or shot_id is not null);
alter table public.model_catalog drop constraint model_catalog_kind_check;
alter table public.model_catalog add check(kind in ('image','clip','voice'));
alter table public.buzzy_relay_calls drop constraint buzzy_relay_calls_tool_check;
alter table public.buzzy_relay_calls add check(tool in ('list_model','upload_file','generate_image','generate_video','get_task','list_voices','generate_audio'));
update storage.buckets set allowed_mime_types=array_cat(allowed_mime_types,array['audio/mpeg','audio/wav','audio/mp4']) where id='production-media';
create or replace function public.decide_try(p_try uuid,p_decision text) returns public.tries language plpgsql security invoker set search_path='' as $$
declare t public.tries;
begin
 if p_decision not in ('approved','rejected') then raise exception 'invalid_decision';end if;
 select * into strict t from public.tries where id=p_try and user_id=auth.uid() for update;
 perform 1 from public.projects where id in (select project_id from public.shots where id=t.shot_id union select project_id from public.video_blocks where id=t.block_id) for update;
 if p_decision='approved' then
 update public.tries set decision='pending' where id<>t.id and kind=t.kind and decision='approved' and (shot_id=t.shot_id or block_id=t.block_id or asset_view_id=t.asset_view_id);
 end if;
 update public.tries set decision=p_decision where id=t.id returning * into t;
 if t.shot_id is not null and t.kind='still' then update public.shots set "stillStatus"=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.shot_id;
 elsif t.shot_id is not null and t.kind='clip' then update public.shots set "clipStatus"=case when p_decision='approved' then 'frei' else 'pruefung' end,clip_review_state=case when p_decision='approved' then null else 'korrigieren' end where id=t.shot_id;
 elsif t.asset_id is not null then update public.assets set still_status=case when p_decision='approved' then 'frei' else 'korrigieren' end where id=t.asset_id; if p_decision='approved' then update public.asset_views set image=t.file_path where id=t.asset_view_id;end if;
 elsif t.block_id is not null then update public.video_blocks set status=case when p_decision='approved' then 'approved' else 'korrigieren' end where id=t.block_id;end if;
 return t;
end $$;
update public.shots s set action='She says the first line to the others at the table, lips moving naturally.', speaker_asset_id=(select a.id from public.assets a where a.user_id=s.user_id and a.name_i18n->>'de'='Die Frau im Kleid' and a.deleted_at is null limit 1) where s.no=9 and s.project_id='8e283098-da84-4a98-b51b-99c0b54ce570';
update public.shots s set action='He says his line to her across the table, lips moving naturally.', speaker_asset_id=(select a.id from public.assets a where a.user_id=s.user_id and a.name_i18n->>'de'='Der Bauherr (Juan)' and a.deleted_at is null limit 1) where s.no=12 and s.project_id='8e283098-da84-4a98-b51b-99c0b54ce570';
update public.shots s set action='She says her line to her husband and the table, lips moving naturally.', speaker_asset_id=(select a.id from public.assets a where a.user_id=s.user_id and a.name_i18n->>'de'='Ältere Dame' and a.deleted_at is null limit 1) where s.no=15 and s.project_id='8e283098-da84-4a98-b51b-99c0b54ce570';
update public.shots s set action='Focus moves from the bag to the face. A faint smile. The traveler says the line aloud, lips moving naturally.', speaker_asset_id=(select a.id from public.assets a where a.user_id=s.user_id and a.name_i18n->>'de'='Junge Reisende' and a.deleted_at is null limit 1) where s.no=16 and s.project_id='8e283098-da84-4a98-b51b-99c0b54ce570';
