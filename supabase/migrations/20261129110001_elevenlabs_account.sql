-- Project directors-bible (hlhxsuvtfyctyjdcyvaw); run elevenlabs_account_20261129_110001
create table public.elevenlabs_connections(user_id uuid primary key references auth.users on delete cascade,key_ciphertext text not null,key_hint text not null,updated_at timestamptz not null default now());
alter table public.elevenlabs_connections enable row level security;
revoke all on public.elevenlabs_connections from anon,authenticated;
alter table public.assets add column voice_source text not null default 'buzzy' check(voice_source in ('buzzy','account'));
alter table public.production_jobs add column voice_source text not null default 'buzzy' check(voice_source in ('buzzy','account')),add column character_count integer check(character_count>=0),add column provider_status integer;
