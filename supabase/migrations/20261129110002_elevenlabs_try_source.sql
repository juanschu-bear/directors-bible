-- Project directors-bible (hlhxsuvtfyctyjdcyvaw); run elevenlabs_try_source_20261129_110002
alter table public.tries drop constraint tries_source_check;
alter table public.tries add check(source in ('manual','buzzy','elevenlabs'));
