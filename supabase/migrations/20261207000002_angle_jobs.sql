-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: Neue Blickwinkel (20261207000002_angle_jobs)
-- A new camera angle of 1 sentence of a cut video: what was filmed again, what it cost, how it went and where the result lies.
-- The row is also the key of the paid request, so a repeated step never pays twice.
create table if not exists public.angle_jobs(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 group_key text not null check(char_length(group_key)<=200),
 keep int not null check(keep>=0 and keep<400),
 status text not null default 'queued' check(status in ('queued','cutting','making','done','failed')),
 request_id text check(request_id is null or char_length(request_id)<=120),
 seconds int not null check(seconds between 3 and 30),
 usd numeric(8,2) not null check(usd>=0),
 from_s numeric(10,3) not null check(from_s>=0),
 input_path text check(input_path is null or char_length(input_path)<=400),
 output_path text check(output_path is null or char_length(output_path)<=400),
 preview_path text check(preview_path is null or char_length(preview_path)<=400),
 width int, height int, duration numeric(8,3),
 lag numeric(6,3) check(lag is null or lag between -1 and 1),
 error text check(error is null or char_length(error)<=200),
 length text not null default 'full' check(length in ('short','full')),
 prompt text check(prompt is null or char_length(prompt)<=2000),
 frames text[],
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now());
create index if not exists angle_jobs_order on public.angle_jobs(order_id,group_key,created_at desc);
alter table public.angle_jobs enable row level security;
drop policy if exists own_angle_jobs on public.angle_jobs;
create policy own_angle_jobs on public.angle_jobs for select to authenticated using(user_id=(select auth.uid()));
grant select on public.angle_jobs to authenticated;
revoke all on public.angle_jobs from anon;
-- Where the table was already made: the length chosen, the camera moves the director wrote, and 4 pictures of the result.
alter table public.angle_jobs add column if not exists length text not null default 'full' check(length in ('short','full'));
alter table public.angle_jobs add column if not exists prompt text check(prompt is null or char_length(prompt)<=2000);
alter table public.angle_jobs add column if not exists frames text[];
