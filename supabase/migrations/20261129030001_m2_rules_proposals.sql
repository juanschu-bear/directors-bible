-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129030001_m2_rules_proposals
alter table public.bible_rules add column name_i18n jsonb not null default '{}',add column category_i18n jsonb not null default '{}';
create function public.rule_matches_shot(scope jsonb,shot uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select coalesce(scope->'all'='true'::jsonb,false) or coalesce(scope->'shots' ? shot::text,false) or exists(
 select 1 from public.shot_references r join public.asset_views v on v.id=r.asset_view_id join public.assets a on a.id=v.asset_id
 where r.shot_id=shot and v.deleted_at is null and a.deleted_at is null and
 ((a.kind='location' and coalesce(scope->'locations' ? a.id::text,false)) or (a.kind='character' and coalesce(scope->'characters' ? a.id::text,false)))
 );
$$;
create or replace function public.recheck_rule_stills() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if pg_trigger_depth()>1 or not exists(select 1 from auth.users where id=coalesce(new.user_id,old.user_id)) then return coalesce(new,old);end if;
 update public.shots s set needs_recheck=true where s.user_id=coalesce(new.user_id,old.user_id) and (
 (tg_op<>'DELETE' and new.status='approved' and s.project_id=new.project_id and public.rule_matches_shot(new.applies_to,s.id)) or
 (tg_op<>'INSERT' and old.status='approved' and s.project_id=old.project_id and public.rule_matches_shot(old.applies_to,s.id)));
 return coalesce(new,old);
end $$;
revoke all on function public.recheck_rule_stills() from public,anon,authenticated;
create table public.rule_proposals (
 id uuid primary key default gen_random_uuid(),user_id uuid not null default auth.uid() references auth.users on delete cascade,
 project_id uuid not null,source_stage integer check(source_stage in (4,5)),source_run_id uuid,
 name text not null,category text not null,name_i18n jsonb not null default '{}',category_i18n jsonb not null default '{}',
 severity text not null check(severity in ('blocker','warning')),prompt_text text not null,check_text text not null,
 applies_to jsonb not null default '{"all":true}',status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 accepted_rule_id uuid references public.bible_rules on delete set null,created_at timestamptz not null default now(),
 foreign key(project_id,user_id) references public.projects(id,user_id) on delete cascade
);
alter table public.rule_proposals enable row level security;
create policy own_proposals on public.rule_proposals for all to authenticated using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,insert,update,delete on public.rule_proposals to authenticated;
revoke all on public.rule_proposals from anon;
create function public.accept_rule_proposal(p_id uuid) returns public.bible_rules language plpgsql security invoker set search_path='' as $$
declare p public.rule_proposals;r public.bible_rules;
begin
 select * into strict p from public.rule_proposals where id=p_id and user_id=auth.uid() for update;
 if p.status='accepted' then select * into strict r from public.bible_rules where id=p.accepted_rule_id;return r;end if;
 if p.status<>'pending' then raise exception 'proposal is not pending';end if;
 insert into public.bible_rules(user_id,project_id,name,category,name_i18n,category_i18n,severity,prompt_text,check_text,applies_to,status)
 values(p.user_id,p.project_id,p.name,p.category,p.name_i18n,p.category_i18n,p.severity,p.prompt_text,p.check_text,p.applies_to,'approved') returning * into r;
 update public.rule_proposals set status='accepted',accepted_rule_id=r.id where id=p.id;return r;
end $$;
revoke all on function public.accept_rule_proposal(uuid) from public,anon;
grant execute on function public.accept_rule_proposal(uuid) to authenticated;
