-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: Aufträge (20261206000003_orders)
-- An order of the order window: clips and a spoken or typed wish go in, the system writes down what it understood, and the cloud director works it off.
create table public.orders(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 project_id uuid not null,
 status text not null default 'understood' check(status in ('understood','running','done','failed')),
 stage text not null default 'wait' check(stage in ('wait','read','plan','render','done')),
 wish text not null default '' check(char_length(wish)<=2000),
 lang text not null default 'de' check(lang in ('de','en','es')),
 clip_ids uuid[] not null default '{}',
 spec jsonb not null default '{}'::jsonb check(jsonb_typeof(spec)='object'),
 plan jsonb,
 outputs jsonb not null default '[]'::jsonb check(jsonb_typeof(outputs)='array'),
 cut_session_id uuid references public.cut_sessions on delete set null,
 series_id uuid references public.series on delete set null,
 error text check(error is null or char_length(error)<=200),
 workflow_id text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
create index orders_project on public.orders(project_id,created_at desc);
alter table public.orders enable row level security;
create policy own_orders on public.orders for select to authenticated using(user_id=(select auth.uid()));
grant select on public.orders to authenticated;
revoke all on public.orders from anon;

-- The series offers all 12 caption styles of the toolbox now.
alter table public.series_items drop constraint if exists series_items_style_check;
alter table public.series_items add constraint series_items_style_check check(style in ('headline','board','cinema','single','glow','pop','type','split','quote','number','quiet','marker'));
