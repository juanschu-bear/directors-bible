-- Project directors-bible (hlhxsuvtfyctyjdcyvaw); run m2_manual_prices_20261129_090003
create table public.model_prices (
 user_id uuid not null references auth.users(id) on delete cascade,
 model text not null, resolution text not null,
 credits numeric not null check (credits >= 0 and credits <= 1000000),
 per text not null check (per in ('generation','second')),
 updated_at timestamptz not null default now(),
 primary key(user_id,model,resolution)
);
alter table public.model_prices enable row level security;
create policy own_prices on public.model_prices for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
alter table public.tries add column actual_credits numeric;
