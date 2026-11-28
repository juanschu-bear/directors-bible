# M1 Backend: integration and operations

## Deployment and current status

- Branch: `backend-m1`, target: `main`.
- Supabase: **directors-bible**, ref **hlhxsuvtfyctyjdcyvaw**, region Frankfurt, organization Onioko Org.
- Dashboard: https://supabase.com/dashboard/project/hlhxsuvtfyctyjdcyvaw
- Vercel: **directors-bible**, personal account `juanschu-bear` (scope `juanschu-bears-projects`).
- `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` configured for Development, Preview and Production. The service-role key is local administration only, not a Vercel variable.
- No production deployment or merge performed by this branch.
- **Provisioned:** Juan's confirmed account (`juan@yufluence.com`) owns the permanent `The Long Table` project (`8e283098-da84-4a98-b51b-99c0b54ce570`), with 31 shots and 12 rules. Import run: `seed_2026-11-28T22:57:11.426Z_46983d18-0829-4bc1-9552-6b54ba127a60`. Password login without JavaScript, authenticated reads and the excerpt for shots 1–4 were verified against this account.
- **Frontend integration pending:** reserved frontend files are untouched. The existing Board still uses its synchronous seed compatibility exports, not the new database query. Do not describe the Board as database-backed until the handoff below is integrated.

## Login

Login routes: `/de/login`, `/en/login`, `/es/login`. Email + password, no public sign-up, no social or anonymous login. Forms work without JavaScript. `getClaims()` verifies sessions in the proxy and data-access layer. Proxy refreshes request and response cookies, including redirects, and preserves locale negotiation. API routes return 401 rather than redirecting to a login HTML page.

The account is already provisioned. For a repeatable import, run `JUAN_EMAIL='juan@yufluence.com' npm run provision:user` with local `.env.local` credentials. This creates only one confirmed account, generates a random password, saves it to ignored `.env.juan-login` with mode 0600, and imports the film. It does not email anyone, expose a password in logs, or put credentials in Git. Give Juan that local file privately. A repeat run preserves the existing password and imported edits.

`supabase/config.toml`: top-level `[auth].enable_signup = false` closes registration. `[auth.email].enable_signup = true` is needed by this CLI to keep the email/password **provider** enabled; setting both to false disables email login as well. The integration test verifies that public registration fails while the existing user's password login succeeds.

Auth implementation follows the [official Supabase SSR guide](https://supabase.com/docs/guides/auth/server-side/nextjs) and the installed Next.js 16 docs. `next/root-params` is only used during rendering, never in Server Actions.

## Frontend contract

All functions below return Promises. Read helpers are **server-only**: use them from Server Components, server actions or route handlers. Browser writes can import the `'use server'` functions from `lib/actions.ts`. Authentication is derived from cookies; never pass a user ID from the UI. Missing/foreign records reject or return null as indicated. Mutation schemas reject unknown fields and invalid values.

Generated database row types are in `lib/supabase/database.types.ts`. `Shot`, `StillStatus`, `ClipStatus` and `formatSeconds(value: number, locale: string): string` remain exported by `lib/shots.ts`. `ShotRecord` adds UUID `id`, `user_id`, `project_id`, notes, models, recheck flag and timestamps to the existing seed fields.

| Function (file) | Parameters | Return |
| --- | --- | --- |
| `listProjects` (`lib/projects.ts`) | none | `ProjectRow[]` for current user |
| `getProjectId` (`lib/projects.ts`) | `projectId?: string` | validated accessible project UUID; omitted selects `The Long Table` |
| `listShots` (`lib/shots.ts`) | `projectId?: string` | `ShotSummary[]`, film order; each row includes `latestTry: TryRecord \| null`, `thumbnailUrl: string \| null` for latest still |
| `getShot` (`lib/shots.ts`) | `no: number, projectId?: string` | `(ShotRecord & { tries: (TryRecord & { signedUrl: string \| null })[] }) \| null`; tries newest first |
| `updateShot` (`lib/actions.ts`) | `id: string, patch: { stillStatus?, clipStatus?, notes?, image_model?, video_model? }` | updated `ShotRow`; status enums unchanged; `video_model` can be null |
| `listRules` (`lib/rules.ts`) | `projectId?: string` | `BibleRuleRow[]`, by category |
| `updateRule` (`lib/actions.ts`) | `id: string, patch: { category?, name?, severity?, prompt_text?, check_text?, applies_to?, status? }` | updated `BibleRuleRow`; severity `blocker \| warning`, status `draft \| approved \| inactive`, applies_to `{ all?: boolean, locations?: UUID[], characters?: UUID[] }` |
| `listAssets` (`lib/assets.ts`) | `projectId?: string` | `(AssetRow & { views: (AssetViewRow & { signedUrl: string \| null })[] })[]` |
| `createAsset` (`lib/actions.ts`) | `{ projectId?: string, kind: 'location' \| 'character' \| 'prop', name: string, description?: string, prompt?: string }` | created `AssetRow` |
| `createAssetView` (`lib/actions.ts`) | `assetId: string, view: string` | created `AssetViewRow`; use `front`, `side`, `back`, `full body`, `face close-up`, or any non-empty label up to 120 characters |
| `signedMediaUrl` (`lib/media.ts`) | `path: string \| null` | `string \| null`; private signed URL valid 900 seconds |
| `uploadManualImage` (`lib/uploads.ts`, server-only) | `file: File, target: { shotId?: string, assetViewId?: string }` | created `TryRow & { signedUrl: string \| null }` |
| `uploadImage` (`lib/upload-client.ts`, browser helper) | same file and target | same created try, through `/api/uploads`; machine error code on failure |
| `login` (`app/[lang]/login/actions.ts`) | `locale: 'de' \| 'en' \| 'es', form: FormData` | redirect; fields `email`, `password` |
| `logout` (same) | `locale: 'de' \| 'en' \| 'es'` | redirect to locale login |

`TryRow` has id, user_id, shot_id or asset_id, optional asset_view_id, kind, prompt_used, file_path, source, supervisor_result, credits_used, decision, created_at. Stored file paths are not public URLs. Missing thumbnails return null; an actual storage error is surfaced instead of silently substituting seed data.

## Required frontend handoff

1. Apply/adapt `docs/handoff/board-database.patch`: import `listShots`, call `const shots = await listShots()`, calculate `totalDuration` from those rows. The current layout already opts out of instant rendering. This patch is documentation only and has **not** changed `app/[lang]/page.tsx`.
2. Replace empty still placeholders with `shot.thumbnailUrl`, keeping the existing fallback when null. Re-fetch URLs after 15 minutes. Display `needs_recheck` separately from the existing still status.
3. Connect file input, drop and clipboard File objects to `uploadImage(file, { shotId: shot.id })` or `{ assetViewId: view.id }`. After success refresh the view; DB sets still status to `pruefung` and returns the new try. The route and helper are implemented; the Board drop UI belongs to Claude.
4. Login texts are complete in **all three** `lib/i18n/de.json`, `en.json`, `es.json` files, keeping the reserved `app/[lang]/dictionaries/*.json` untouched. Merge the `login` keys into those main dictionaries when integrating the login design, then use `getDictionary()` there. Add a logout form using `logout.bind(null, lang)` and the translated logout text.
5. After the Board switches to `listShots`, remove the deprecated `shots` / `totalDuration` exports and JSON import in `lib/shots.ts`. They exist only to keep the unchanged frontend compiling and rendering during parallel work. `listShots` and `getShot` always read Supabase; there is no seed fallback in them.

## HTTP endpoints

- `GET /api/shots?projectId=UUID` → shot summaries; optional `no=1` → a single shot with all tries (404 if missing).
- `POST /api/uploads` → multipart `file` and **exactly one** `shotId` / `assetViewId`; 201 + try JSON. Requires session cookies and same-origin `Origin`. PNG/JPEG/WebP, signature checked, **4 MiB maximum** to fit Vercel's request limit. Objects are stored under `<user UUID>/<random UUID>.<extension>`. Metadata and status update commit in one SQL RPC. Failed metadata writes delete the uploaded object; cleanup failures are logged. A post-commit URL-signing failure returns null, never a misleading failed upload.
- `GET /api/exports?format=txt&shots=1,2,3,4` → D13 text excerpt, film order, all nine requested fields. All selected numbers must exist; ranges such as `1-4` are intentionally rejected.
- `GET /api/exports?format=csv` → full shot table, UTF-8 BOM, CRLF, escaped quotes and formula-injection protection. Optional `projectId` on both export forms. Source film text remains English; user-authored content is not translated.

Pure formatters in `lib/exports.ts`: `plannerExcerpt(shots: ExportShot[]): string`, `shotTableCsv(shots: Record<string, unknown>[]): string`, `parseShotNumbers(value: string | null): number[]`, `csvCell(value: unknown): string`.

## Database and import

Every application table has `user_id`, authenticated ownership RLS and cross-owner composite foreign keys. An anonymous caller has no table access. Private storage restricts reads/inserts/deletes to the owner's UUID prefix; object updates are disabled. Six tables: projects, shots, bible_rules, assets, asset_views, tries.

All migrations explicitly name **directors-bible (hlhxsuvtfyctyjdcyvaw)** and a unique run name. Applied migrations:

- `20261128223001_m1_schema.sql`: tables, constraints, ownership policies, indexes, atomic image RPC.
- `20261128223002_private_storage.sql`: private image/video bucket and object policies.
- `20261128224501_rule_cascade_guard.sql`: avoid invalidating shots during parent cascade deletion.
- `20261128225501_stable_rule_seed_key.sql`: stable rule import identity, preserving renamed rules on repeat imports.
- `20261128225001_rule_trigger_auth_delete.sql`: narrowly scoped, search-path-pinned trigger permits the Auth service to delete users without application-table permission errors; invocation is revoked from API roles.

Rule insertion/edit/deletion conservatively marks **all** shots in the same project `needs_recheck = true`. Fine-grained location/character dependency resolution belongs to later supervisor work. New manual images clear that flag and set `pruefung`. Seed texts are verbatim from spec section 4; prompt/check text initially use the same approved sentence. Initial severity is blocker, except likeness is warning because it is only a hint for Juan. These defaults remain editable.

Import: `IMPORT_USER_ID=UUID npm run import:seed`. Project ref is guarded. Upserts ignore existing rows so repeat imports do not overwrite notes, statuses, prompts or rule edits. Import prints a unique run ID and count verification. It imports rules before new shots so initially empty stills are not flagged for recheck. `data/shots.json` remains the canonical import source, not the database access implementation.

## Verification

- `npm test`: five focused tests covering D13 formatting, selection validation, CSV safety, image validation and seed invariants.
- `npm run build`: production build and TypeScript.
- `npm run lint`: no errors; two existing image warnings in the reserved Board.
- `npm run start` then `npm run test:integration`: real Supabase + headless Chromium; requires `npx playwright install chromium` once and local service key. Creates isolated temporary users, tests closed sign-up, locale login forms, password login with JavaScript disabled, expired-session cookie refresh, API protection, repeated imports preserving notes, statuses and renamed rules, shot/asset uploads, status/prompt history, signed/private URLs, all six RLS tables, cross-owner references, CSRF, invalid files, rule invalidation and text/CSV exports. Cleans test users, rows and media in finally.

No Buzzy calls, supervisor inference, PDF export, video production, automatic retries or clip checking are included in M1. Live Board wiring and its final end-to-end acceptance remain pending Claude's reserved-file integration; the permanent account and seed import are complete.
