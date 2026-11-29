-- Project directors-bible (hlhxsuvtfyctyjdcyvaw); run voice_library_limit_20261129_120001
create table public.elevenlabs_library_requests(id bigint generated always as identity primary key,user_id uuid not null references auth.users on delete cascade,cost integer not null check(cost between 1 and 600),created_at timestamptz not null default clock_timestamp());
create index on public.elevenlabs_library_requests(user_id,created_at);
alter table public.elevenlabs_library_requests enable row level security;
revoke all on public.elevenlabs_library_requests from anon,authenticated;
create function public.consume_voice_library(p_user uuid,p_cost integer) returns boolean language plpgsql security definer set search_path='' as $$
declare spent integer;
begin
 if p_cost<1 or p_cost>600 then raise exception 'invalid_cost';end if;
 perform 1 from public.elevenlabs_connections where user_id=p_user for update;
 if not found then return false;end if;
 delete from public.elevenlabs_library_requests where user_id=p_user and created_at<=clock_timestamp()-interval '60 seconds';
 select coalesce(sum(cost),0) into spent from public.elevenlabs_library_requests where user_id=p_user;
 if spent+p_cost>600 then return false;end if;
 insert into public.elevenlabs_library_requests(user_id,cost) values(p_user,p_cost);return true;
end $$;
revoke all on function public.consume_voice_library(uuid,integer) from public,anon,authenticated;
grant execute on function public.consume_voice_library(uuid,integer) to service_role;
