-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: Serienfertigung (20261206000002_series)
-- A series: 1 order that turns the moments of some clips into many finished clips. The plan is kept item by item, so it can be looked at before anything is cut.
create table public.series(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 title text not null check(char_length(title) between 1 and 120),
 settings jsonb not null check(jsonb_typeof(settings)='object'),
 status text not null default 'planned' check(status in ('planned','rendering','done')),
 workflow_id text,
 archived_at timestamptz,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
create index series_project on public.series(project_id,created_at desc);
create table public.series_items(
 id uuid primary key default gen_random_uuid(),
 series_id uuid not null references public.series(id) on delete cascade,
 user_id uuid not null references auth.users on delete cascade,
 position int not null check(position>=0),
 title text not null default '' check(char_length(title)<=120),
 board text not null default '' check(char_length(board)<=80),
 parts jsonb not null check(jsonb_typeof(parts)='array'),
 style text not null check(style in ('headline','board','cinema','single')),
 duration numeric not null check(duration>0),
 kind text not null check(kind in ('talk','montage')),
 variant_of int,
 status text not null default 'planned' check(status in ('planned','dropped','queued','rendering','ready','failed')),
 error text check(error is null or char_length(error)<=200),
 variant_id uuid references public.variants(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(series_id,position));
create index series_items_series on public.series_items(series_id,position);
alter table public.series enable row level security;
alter table public.series_items enable row level security;
create policy own_series on public.series for select to authenticated using(user_id=(select auth.uid()));
create policy own_series_items on public.series_items for select to authenticated using(user_id=(select auth.uid()));
grant select on public.series,public.series_items to authenticated;
revoke all on public.series,public.series_items from anon;
