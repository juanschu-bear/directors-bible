-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261201000006_knowledge
-- Knowledge base: the brand in 6 answers, the ways of thinking the ideas are written from, and everything the film maker throws in
-- (articles, documents, loose ideas). Ideas are written from this. Inspirations get a category so they can be sorted and folded.
create table public.brand_profiles(
 user_id uuid primary key references auth.users on delete cascade,
 profile jsonb not null default '{}',
 minds text[] not null default '{reptile,proof,thesis}',
 updated_at timestamptz not null default now());
alter table public.brand_profiles enable row level security;
create policy own_brand_profile on public.brand_profiles for select to authenticated using(user_id=(select auth.uid()));
grant select on public.brand_profiles to authenticated;
revoke all on public.brand_profiles from anon;

create table public.knowledge_items(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 title text not null check(char_length(title) between 1 and 160),
 category text not null default '' check(char_length(category)<=60),
 body text not null check(char_length(body) between 1 and 40000),
 source text not null default '' check(char_length(source)<=600),
 archived_at timestamptz,
 created_at timestamptz not null default now());
create index knowledge_items_user on public.knowledge_items(user_id,created_at desc);
alter table public.knowledge_items enable row level security;
create policy own_knowledge_items on public.knowledge_items for select to authenticated using(user_id=(select auth.uid()));
grant select on public.knowledge_items to authenticated;
revoke all on public.knowledge_items from anon;

alter table public.inspirations add column category text not null default '' check(char_length(category)<=60);
