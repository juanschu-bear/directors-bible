-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000004_material
-- Material: uploaded clips are sorted into named folders inside their project, and spoken takes made in the voice studio are kept as material.
alter table public.source_clips add column folder text not null default '' check(char_length(folder)<=80);
create index source_clips_folder on public.source_clips(project_id,folder,name);

create table public.voice_takes(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 folder text not null default '' check(char_length(folder)<=80),
 voice_id text not null check(char_length(voice_id) between 1 and 120),
 voice_name text not null check(char_length(voice_name) between 1 and 120),
 model text not null check(char_length(model) between 1 and 80),
 text text not null check(char_length(text) between 1 and 5000),
 file_path text not null,
 byte_size bigint not null check(byte_size>0),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 check(split_part(file_path,'/',1)=user_id::text));
create index voice_takes_project on public.voice_takes(project_id,created_at desc);
alter table public.voice_takes enable row level security;
create policy own_voice_takes on public.voice_takes for select to authenticated using(user_id=(select auth.uid()));
grant select on public.voice_takes to authenticated;
revoke all on public.voice_takes from anon;
