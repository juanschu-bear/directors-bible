-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000002_source_clips
-- Cut and gallery: clips brought in from outside (made in another tool, filmed, older footage) as cutting material of a project.
create table public.source_clips(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 name text not null check(char_length(name) between 1 and 120),
 file_path text not null,
 thumbnail_path text,
 content_type text not null check(content_type in ('video/mp4','video/quicktime')),
 byte_size bigint not null check(byte_size>0),
 duration numeric not null check(duration>0),
 width int not null check(width>0),
 height int not null check(height>0),
 status text not null default 'uploading' check(status in ('uploading','ready')),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 check(split_part(file_path,'/',1)=user_id::text),
 check(thumbnail_path is null or split_part(thumbnail_path,'/',1)=user_id::text));
create index source_clips_project on public.source_clips(project_id,name);
alter table public.source_clips enable row level security;
create policy own_source_clips on public.source_clips for select to authenticated using(user_id=(select auth.uid()));
grant select on public.source_clips to authenticated;
revoke all on public.source_clips from anon;
