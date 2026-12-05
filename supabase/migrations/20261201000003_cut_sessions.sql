-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000003_cut_sessions
-- Director's Cut: a cut is reported step by step while it happens, so it can be watched live and played back later.
create table public.cut_sessions(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 title text not null check(char_length(title) between 1 and 120),
 status text not null default 'live' check(status in ('live','done','stopped')),
 variant_id uuid references public.variants on delete set null,
 event_count int not null default 0 check(event_count>=0),
 started_at timestamptz not null default now(),
 last_at timestamptz not null default now(),
 finished_at timestamptz,
 archived_at timestamptz,
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
create index cut_sessions_project on public.cut_sessions(project_id,started_at desc);
alter table public.cut_sessions enable row level security;
create policy own_cut_sessions on public.cut_sessions for select to authenticated using(user_id=(select auth.uid()));
grant select on public.cut_sessions to authenticated;
revoke all on public.cut_sessions from anon;

create table public.cut_events(
 session_id uuid not null references public.cut_sessions on delete cascade,
 seq int not null check(seq>0),
 user_id uuid not null references auth.users on delete cascade,
 step text not null check(step in ('material','listen','select','pauses','timeline','music','check','deliver')),
 kind text not null check(kind ~ '^[a-z_]{1,24}$'),
 data jsonb not null default '{}'::jsonb check(octet_length(data::text)<=32768),
 t numeric not null check(t>=0),
 created_at timestamptz not null default now(),
 primary key(session_id,seq));
alter table public.cut_events enable row level security;
create policy own_cut_events on public.cut_events for select to authenticated using(user_id=(select auth.uid()));
grant select on public.cut_events to authenticated;
revoke all on public.cut_events from anon;
