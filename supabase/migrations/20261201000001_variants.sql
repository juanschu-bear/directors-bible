-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000001_variants
-- Cut and gallery: music as material, and every finished version of a film in 1 place.
create table public.music_tracks(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 name text not null check(char_length(name) between 1 and 120),
 file_path text not null,
 content_type text not null check(content_type in ('audio/mpeg','audio/wav','audio/mp4')),
 byte_size bigint not null check(byte_size>0),
 duration numeric check(duration is null or duration>0),
 status text not null default 'uploading' check(status in ('uploading','ready')),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 check(split_part(file_path,'/',1)=user_id::text));
create index music_tracks_project on public.music_tracks(project_id,created_at);
alter table public.music_tracks enable row level security;
create policy own_music on public.music_tracks for select to authenticated using(user_id=(select auth.uid()));
grant select on public.music_tracks to authenticated;
revoke all on public.music_tracks from anon;

create table public.variants(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 title text not null check(char_length(title) between 1 and 120),
 hook text not null default '' check(char_length(hook)<=80),
 format text not null check(format in ('16:9','9:16','1:1')),
 duration numeric not null check(duration>0),
 width int not null check(width>0),
 height int not null check(height>0),
 subtitles text not null default 'none' check(subtitles in ('none','words','sentences')),
 music_id uuid references public.music_tracks(id) on delete set null,
 music_label text not null default '' check(char_length(music_label)<=120),
 plan jsonb not null default '{}',
 source text not null check(source in ('claude','upload','render')),
 status text not null default 'uploading' check(status in ('uploading','new','approved','fix','posted')),
 fix_note text check(fix_note is null or char_length(fix_note) between 1 and 500),
 fixed_note text,
 replaces uuid references public.variants(id) on delete set null,
 posted jsonb not null default '[]',
 file_path text not null,
 thumbnail_path text,
 content_type text not null check(content_type in ('video/mp4','video/quicktime')),
 byte_size bigint not null check(byte_size>0),
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,
 check(split_part(file_path,'/',1)=user_id::text),
 check(thumbnail_path is null or split_part(thumbnail_path,'/',1)=user_id::text));
create index variants_project on public.variants(project_id,created_at desc);
alter table public.variants enable row level security;
create policy own_variants on public.variants for select to authenticated using(user_id=(select auth.uid()));
grant select on public.variants to authenticated;
revoke all on public.variants from anon;
