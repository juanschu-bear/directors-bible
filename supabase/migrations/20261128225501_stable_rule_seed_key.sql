-- Project: directors-bible (hlhxsuvtfyctyjdcyvaw)
-- Run: 20261128225501_stable_rule_seed_key
-- A user can rename a rule; subsequent imports must not recreate its old name.
alter table public.bible_rules add column seed_key text;
create unique index bible_rules_seed_identity on public.bible_rules(project_id,seed_key);
