-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000005_inspirations
-- Inspiration: a video the user likes is taken apart into what makes it work, and turned into ideas in the user's own voice.
-- Only contact sheets of still frames are kept, never the video itself.
create table public.inspirations(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 title text not null check(char_length(title) between 1 and 160),
 liked text not null default '' check(char_length(liked)<=2000),
 voice text not null default '' check(char_length(voice)<=4000),
 language text not null default 'de' check(language in ('de','en','es')),
 duration numeric not null check(duration>0),
 frames int not null check(frames>0),
 sheet_paths text[] not null default '{}',
 status text not null default 'analysing' check(status in ('analysing','ready','failed')),
 analysis jsonb,
 model text,
 input_tokens int,
 output_tokens int,
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
create index inspirations_project on public.inspirations(project_id,created_at desc);
alter table public.inspirations enable row level security;
create policy own_inspirations on public.inspirations for select to authenticated using(user_id=(select auth.uid()));
grant select on public.inspirations to authenticated;
revoke all on public.inspirations from anon;
