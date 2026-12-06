-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: Momente in Clips (20261206000001_clip_readings)
-- What the platform found in a clip: the transcript, the measurements and the moments worth cutting a clip around. 1 reading per clip; reading again replaces it.
create table public.clip_readings(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 clip_id uuid not null references public.source_clips(id) on delete cascade,
 status text not null default 'queued' check(status in ('queued','reading','ready','failed')),
 error text check(error is null or char_length(error)<=200),
 lang text not null default 'de' check(lang in ('de','en','es')),
 language text not null default '' check(char_length(language)<=12),
 summary text not null default '' check(char_length(summary)<=1000),
 words jsonb not null default '[]'::jsonb check(jsonb_typeof(words)='array'),
 measures jsonb check(measures is null or jsonb_typeof(measures)='object'),
 moments jsonb not null default '[]'::jsonb check(jsonb_typeof(moments)='array'),
 model text,
 input_tokens int check(input_tokens>=0),
 output_tokens int check(output_tokens>=0),
 transcript_seconds numeric check(transcript_seconds>=0),
 workflow_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(clip_id),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
create index clip_readings_project on public.clip_readings(project_id,status);
alter table public.clip_readings enable row level security;
create policy own_clip_readings on public.clip_readings for select to authenticated using(user_id=(select auth.uid()));
grant select on public.clip_readings to authenticated;
revoke all on public.clip_readings from anon;
