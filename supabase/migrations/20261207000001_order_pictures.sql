-- A picture for a video of an order can be generated when nothing in the material or the free database shows it:
-- the job and its try then belong to the order instead of a shot, an asset, a block or a narration line.
alter table public.production_jobs add column if not exists order_id uuid references public.orders(id) on delete cascade;
alter table public.production_jobs add column if not exists order_picture text check (order_picture is null or length(order_picture) <= 200);
do $$ declare c text;begin
 for c in select conname from pg_constraint where conrelid='public.production_jobs'::regclass and contype='c' and pg_get_constraintdef(oid) like '%num_nonnulls%' loop execute format('alter table public.production_jobs drop constraint %I',c);end loop;
end $$;
alter table public.production_jobs add check(num_nonnulls(shot_id,asset_view_id,block_id,narration_line_id,order_id)=1);
alter table public.production_jobs add check(order_id is null or kind='clip');
create index if not exists production_jobs_order_idx on public.production_jobs(order_id) where order_id is not null;

alter table public.tries add column if not exists order_id uuid references public.orders(id) on delete cascade;
alter table public.tries drop constraint if exists tries_one_target;
alter table public.tries add constraint tries_one_target check(num_nonnulls(shot_id,asset_id,block_id,narration_line_id,order_id)=1);
