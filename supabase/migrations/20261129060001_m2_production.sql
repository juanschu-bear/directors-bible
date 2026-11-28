-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129060001_m2_production
create table public.buzzy_connections(user_id uuid primary key references auth.users on delete cascade, encrypted_tokens text not null, client_id text not null, expires_at timestamptz not null, status text not null default 'connected', refresh_lock timestamptz, updated_at timestamptz not null default now());
create table public.buzzy_oauth_states(state_hash text primary key,user_id uuid not null references auth.users on delete cascade,encrypted_verifier text not null,client_id text not null,redirect_uri text not null,expires_at timestamptz not null);
alter table public.buzzy_connections enable row level security;
alter table public.buzzy_oauth_states enable row level security;
revoke all on public.buzzy_connections,public.buzzy_oauth_states from anon,authenticated;
create table public.model_catalog(id text not null,user_id uuid not null references auth.users on delete cascade,kind text not null check(kind in ('image','clip')),name text not null,spec jsonb not null,raw jsonb not null,synced_at timestamptz not null default now(),primary key(id,user_id));
create table public.production_jobs(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,project_id uuid not null,kind text not null check(kind in ('image','clip')),shot_id uuid,asset_view_id uuid,block_id uuid,model text not null,prompt text not null,parameters jsonb not null,references_json jsonb not null default '[]',status text not null default 'quoted',buzzy_task_id text,error text,credits numeric not null check(credits>=0),max_attempts int not null default 1 check(max_attempts between 1 and 3),attempt int not null default 0,workflow_id text,quote_expires_at timestamptz not null default now()+interval '10 minutes',created_at timestamptz not null default now(),unique(id,user_id),check(num_nonnulls(shot_id,asset_view_id,block_id)=1),foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade,foreign key(shot_id,user_id) references public.shots(id,user_id),foreign key(asset_view_id,user_id) references public.asset_views(id,user_id),foreign key(block_id,user_id) references public.video_blocks(id,user_id));
alter table public.projects add column monthly_credit_limit numeric not null default 0 check(monthly_credit_limit>=0);
create table public.credit_ledger(id uuid primary key default gen_random_uuid(),user_id uuid not null references auth.users on delete cascade,project_id uuid not null,job_id uuid not null references public.production_jobs on delete cascade,attempt int not null,amount numeric not null check(amount>=0),status text not null check(status in ('reserved','spent','released')),created_at timestamptz not null default now(),unique(job_id,attempt),foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade);
alter table public.tries add column job_id uuid references public.production_jobs,add column job_attempt int;
create unique index one_try_per_attempt on public.tries(job_id,job_attempt);
do $$ declare t text; begin foreach t in array array['model_catalog','production_jobs','credit_ledger'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy own_reads on public.%I for select to authenticated using(user_id=auth.uid())',t);
 execute format('grant select on public.%I to authenticated',t);
 execute format('revoke all on public.%I from anon',t);
end loop;end $$;
create function public.reserve_job(p_job uuid,p_user uuid,p_attempt int) returns public.production_jobs language plpgsql security definer set search_path='' as $$
declare j public.production_jobs;p public.projects;spent numeric;
begin
 select * into strict j from public.production_jobs where id=p_job and user_id=p_user for update;
 if exists(select 1 from public.credit_ledger where job_id=j.id and attempt=p_attempt) then return j; end if;
 if p_attempt<>j.attempt+1 or p_attempt>j.max_attempts or (j.kind='clip' and p_attempt<>1) then raise exception 'invalid_attempt';end if;
 if p_attempt=1 and (j.status<>'quoted' or j.quote_expires_at<now()) then raise exception 'quote_expired';end if;
 if p_attempt>1 and j.status<>'retry_ready' then raise exception 'invalid_retry';end if;
 select * into strict p from public.projects where id=j.project_id and user_id=p_user and archived_at is null for update;
 select coalesce(sum(amount),0) into spent from public.credit_ledger where project_id=p.id and status in ('reserved','spent') and created_at>=date_trunc('month',now() at time zone 'UTC');
 if spent+j.credits>p.monthly_credit_limit then raise exception 'monthly_credit_limit';end if;
 insert into public.credit_ledger(user_id,project_id,job_id,attempt,amount,status) values(p_user,p.id,j.id,p_attempt,j.credits,'reserved');
 update public.production_jobs set status='queued',attempt=p_attempt,buzzy_task_id=null where id=j.id returning * into j;return j;
end $$;
revoke all on function public.reserve_job(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.reserve_job(uuid,uuid,int) to service_role;
