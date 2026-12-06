-- A job that needed a decision can be settled: by hand ("done"), or because its shot got an approved image anyway.
alter table public.production_jobs add column if not exists settled_at timestamptz;
create index if not exists production_jobs_open_idx on public.production_jobs (user_id, status) where settled_at is null;
