-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261129090002_m2_exact_once_relay
-- Ephemeral capabilities for Anthropic's MCP connector. Never readable by browsers.
create table public.buzzy_relay_calls (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users on delete cascade,
 token_hash text not null unique, tool text not null check(tool in ('list_model','upload_file','generate_image','generate_video','get_task')),
 expected_input jsonb not null, status text not null default 'ready' check(status in ('ready','executing','complete','uncertain')),
 session_ciphertext text, response jsonb, expires_at timestamptz not null default now()+interval '15 minutes',created_at timestamptz not null default now()
);
alter table public.buzzy_relay_calls enable row level security;
revoke all on public.buzzy_relay_calls from anon,authenticated;
