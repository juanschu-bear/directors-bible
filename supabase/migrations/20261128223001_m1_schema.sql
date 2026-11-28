-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261128223001_m1_schema
create table public.projects (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 title text not null, target_length numeric not null default 90.5 check(target_length > 0), language text not null default 'en', aspect_ratio text not null default '16:9',
 created_at timestamptz not null default now(), unique(id,user_id), unique(user_id,title)
);
create table public.shots (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null, no integer not null check(no > 0), act integer not null,
 "actName" text not null, "actSub" text not null, "desc" text not null, action text not null, size text not null,
 angle text not null, move text not null, dur numeric not null check(dur > 0), purpose text not null, prompt text not null, attach text not null, vo text,
 "stillStatus" text not null default 'offen' check("stillStatus" in ('frei','pruefung','korrigieren','prompt','offen')),
 "clipStatus" text not null default 'offen' check("clipStatus" in ('frei','pruefung','prompt','offen')),
 notes text not null default '', image_model text not null default 'Seedream 5.5', video_model text,
 needs_recheck boolean not null default false, created_at timestamptz not null default now(),
 unique(id,user_id), unique(project_id,no), foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade
);
create table public.bible_rules (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null, category text not null, name text not null,
 severity text not null check(severity in ('blocker','warning')), prompt_text text not null, check_text text not null,
 applies_to jsonb not null default '{"all":true}' check(jsonb_typeof(applies_to) = 'object'),
 status text not null default 'approved' check(status in ('draft','approved','inactive')),
 created_at timestamptz not null default now(), unique(project_id,name),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade
);
create table public.assets (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null, kind text not null check(kind in ('location','character','prop')), name text not null,
 description text not null default '', prompt text not null default '',
 still_status text not null default 'offen' check(still_status in ('frei','pruefung','korrigieren','prompt','offen')),
 created_at timestamptz not null default now(), unique(id,user_id),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade
);
create table public.asset_views (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 asset_id uuid not null, view text not null check(length(view) between 1 and 120), image text,
 created_at timestamptz not null default now(), unique(id,asset_id,user_id), unique(asset_id,view),
 foreign key(asset_id,user_id) references public.assets(id,user_id) on delete cascade,
 check(image is null or split_part(image,'/',1) = user_id::text)
);
create table public.tries (
 id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
 shot_id uuid, asset_id uuid, asset_view_id uuid, kind text not null check(kind in ('still','clip')),
 prompt_used text not null default '', file_path text not null,
 source text not null check(source in ('manual','buzzy')), supervisor_result jsonb, credits_used numeric not null default 0 check(credits_used >= 0),
 decision text check(decision in ('approved','rejected','pending')), created_at timestamptz not null default now(),
 check(num_nonnulls(shot_id,asset_id) = 1), check(asset_view_id is null or asset_id is not null),
 check(split_part(file_path,'/',1) = user_id::text),
 foreign key(shot_id,user_id) references public.shots(id,user_id) on delete cascade,
 foreign key(asset_id,user_id) references public.assets(id,user_id) on delete cascade,
 foreign key(asset_view_id,asset_id,user_id) references public.asset_views(id,asset_id,user_id) on delete cascade
);
create index shots_owner_project on public.shots(user_id,project_id);
create index rules_owner_project on public.bible_rules(user_id,project_id);
create index assets_owner_project on public.assets(user_id,project_id);
create index views_owner_asset on public.asset_views(user_id,asset_id);
create index tries_shot_latest on public.tries(user_id,shot_id,created_at desc,id desc);
create index tries_asset_latest on public.tries(user_id,asset_id,created_at desc,id desc);
do $$ declare t text; begin
 foreach t in array array['projects','shots','bible_rules','assets','asset_views','tries'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('create policy own_rows on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)',t);
 execute format('grant select, insert, update, delete on public.%I to authenticated',t);
 execute format('revoke all on public.%I from anon',t);
 end loop;
end $$;

-- Conservative invalidation: rule edits invalidate every still in the same project.
create function public.recheck_rule_stills() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
 update public.shots set needs_recheck = true where project_id = coalesce(new.project_id,old.project_id);
 return coalesce(new,old);
end $$;
create trigger rule_recheck after insert or update or delete on public.bible_rules for each row execute function public.recheck_rule_stills();

-- Atomic metadata commit after storage upload. Caller identity is always the JWT.
create function public.record_manual_image(p_path text,p_shot_id uuid default null,p_asset_view_id uuid default null,p_prompt text default null)
returns public.tries language plpgsql security invoker set search_path = '' as $$
declare target_asset uuid; original_prompt text; result public.tries;
begin
 if auth.uid() is null or num_nonnulls(p_shot_id,p_asset_view_id) <> 1 or split_part(p_path,'/',1) <> auth.uid()::text then
 raise exception 'invalid upload target' using errcode = '22023'; end if;
 if not exists(select 1 from storage.objects where bucket_id='production-media' and name=p_path) then raise exception 'missing upload'; end if;
 if p_shot_id is not null then
 select prompt into strict original_prompt from public.shots where id=p_shot_id for update;
 update public.shots set "stillStatus"='pruefung', needs_recheck=false where id=p_shot_id;
 else
 select v.asset_id,a.prompt into strict target_asset,original_prompt from public.asset_views v join public.assets a on a.id=v.asset_id where v.id=p_asset_view_id for update of v,a;
 update public.asset_views set image=p_path where id=p_asset_view_id;
 update public.assets set still_status='pruefung' where id=target_asset;
 end if;
 insert into public.tries(user_id,shot_id,asset_id,asset_view_id,kind,prompt_used,file_path,source,decision)
 values(auth.uid(),p_shot_id,target_asset,p_asset_view_id,'still',coalesce(p_prompt,original_prompt),p_path,'manual','pending') returning * into result;
 return result;
end $$;
revoke all on function public.record_manual_image(text,uuid,uuid,text) from public,anon;
grant execute on function public.record_manual_image(text,uuid,uuid,text) to authenticated;
