-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261205000001_hooks
-- Hooks: the first sentences of the film maker's own videos, with what they brought, sorted by theme, audience and form.
-- First sentences of other people's videos are not copied here; the page reads them from the inspirations.
create table public.hooks(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users on delete cascade,
 line text not null check(char_length(line) between 1 and 600),
 language text not null default 'es' check(language in ('de','en','es')),
 theme text not null default '' check(char_length(theme)<=80),
 theme_about text not null default '' check(char_length(theme_about)<=200),
 audience text not null default '' check(char_length(audience)<=200),
 form text not null default '' check(form in ('','question','thesis','accusation','confession','invitation','number','warning','irony','scene','command','promise','comparison','reversal')),
 origin text not null default 'own' check(origin in ('voice','script','talk','own')),
 views int check(views>=0),
 likes int check(likes>=0),
 comments int check(comments>=0),
 saves int check(saves>=0),
 words_per_minute int check(words_per_minute between 1 and 600),
 seconds int check(seconds between 1 and 7200),
 url text not null default '' check(char_length(url)<=600),
 posted_on date,
 -- A small picture of the video itself, kept in the row so nothing has to be uploaded or fetched from the platform it was posted on.
 thumb text not null default '' check(char_length(thumb)<=24000 and (thumb='' or thumb like 'data:image/%')),
 -- The id of the video where it was posted, so the same video is never taken in twice.
 source_ref text not null default '' check(char_length(source_ref)<=80),
 archived_at timestamptz,
 created_at timestamptz not null default now());
create index hooks_user on public.hooks(user_id,created_at desc);
create unique index hooks_source on public.hooks(user_id,source_ref) where source_ref<>'';
alter table public.hooks enable row level security;
create policy own_hooks on public.hooks for select to authenticated using(user_id=(select auth.uid()));
grant select on public.hooks to authenticated;
revoke all on public.hooks from anon;
