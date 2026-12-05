# M2 backend delivery — follow-up PR #4

Branch `backend-m2`, based on `frontend-m1`; target `frontend-m1`. Supabase project: **directors-bible (hlhxsuvtfyctyjdcyvaw)**. PR #2 was merged after the first delivery; this follow-up PR contains the remaining changes. The current `frontend-m1` (through `6cf8d45`) is merged into this branch without replacing Claude’s work. Each section was committed and pushed independently. All eight implementation sections are pushed. Buzzy OAuth and a real model read through the guarded Anthropic MCP connector succeeded. Paid production remains blocked because live list_model returns no prices; this is not a claim of end-to-end live generation.

## Section 1 — direct media uploads

`uploadImage(file: File, target: { shotId?: UUID, assetViewId?: UUID }): Promise<UploadedTry>` in `lib/upload-client.ts` retains its M1 signature. `uploadClip(file: File, target: { shotId?: UUID, blockId?: UUID }): Promise<UploadedTry>` adds clips. Exactly one target is required. `UploadedTry` is a database try row plus `signedUrl: string | null` and `thumbnailUrl: string | null`.

Bytes go browser → Supabase Storage using signed, resumable TUS uploads (6 MiB chunks), not through a Vercel function. PNG/JPEG/WebP: 30 MiB. MP4/MOV/WebM: 500 MiB. `POST /api/uploads/sign` accepts `{kind: 'still'|'clip', contentType, size, shotId?, assetViewId?, blockId?}` and returns `{uploadId,path,token,signedUploadUrl,bucket,resumableEndpoint}`. `POST /api/uploads/complete` accepts `{uploadId}` and returns `UploadedTry`. Both require a session and same-origin request. Server-only equivalents: `beginUpload(input)` and `completeUpload(uploadId)` in `lib/direct-uploads.ts`.

Completion independently verifies target ownership, expiry, storage size/type and file signature. Sharp decodes stills and creates a stored WebP thumbnail, max 512px. Metadata, target status and try history commit atomically; repeated completion returns the same try. Image decode has a 100-megapixel limit. Clips are read using Range for header verification; complete decode/frame inspection comes in section 5. The authenticated storage object path is immutable. Upload tokens expire; unfinished intents expire after 24 hours. Abandoned objects are not automatically removed yet; this remains an operations follow-up.

`listShots()` now signs the stored thumbnail where present, with original-image fallback for M1 records. `video_blocks` identities are introduced for clip targets; the complete block editor/seed comes in section 7. Legacy `POST /api/uploads` stays compatible for small M1 clients.

Environment: `SUPABASE_SERVICE_ROLE_KEY` is now required **server-only** and has been installed as a protected variable in Vercel Preview/Production (encrypted in Development). No server credential is returned to the browser. Supabase global and bucket limits are 500 MiB. Migration: `20261129010001_m2_direct_uploads.sql`.

**Claude handoff:** the original 4 MiB frontend precheck has since been updated by Claude. The backend helper supports 30 MiB images and 500 MiB clips. Continue wiring the production/video controls described in parts 6–8.

Official references: [signed uploads](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [resumable/presigned uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads), [Sharp resizing](https://sharp.pixelplumbing.com/api-resize/).

Validation for section 1: production build passed; 7 unit tests passed; live Supabase/Chromium integration passed including a 6.7 MB signed TUS upload, thumbnail dimensions, repeat completion returning the same try, oversize rejection, closed signup and tenant isolation. The maximum 500 MiB transfer has not been bandwidth-tested. No generation credits were spent.

## Section 2 — reusable world and character library

Imported into Juan's project: 19 world assets, 8 characters, 18 private preview images with stored thumbnails, and 72 ordered references covering all 31 shots. Six additional placeholder assets preserve unknown legacy labels (`Pic_2`, `Pic_3_new`, `pic_8_new`, `Pic_5`, `pic_6_new`, `Pic_7`): no source file establishes their picture mapping, so they deliberately have no image. Original `shots.attach` text is retained for existing UI/exports. `Man (3-panel sheet)` is a separate missing view of Juan, not a duplicate character. Import script: `node --env-file=.env.local --env-file=.env.juan-login scripts/import-world.mjs`; repeat runs preserve user edits/images. Every character gets the five standard view rows through a database trigger, including characters created via existing `createAsset`.

| Function | File | Parameters | Return |
| --- | --- | --- | --- |
| `listAssets` | `lib/assets.ts` | `projectId?: UUID` | assets linked through `project_assets`, with `views[].signedUrl` |
| `listLibraryAssets` | `lib/assets.ts` | `kind?: 'location'\|'character'\|'prop'` | all current-user non-archived assets with views |
| `listShotReferences` | `lib/assets.ts` | `shotId: UUID` | ordered references with `original_label`, nested view/asset and `signedUrl` |
| `createLibraryAsset` | `lib/asset-actions.ts` | `{kind,name,name_i18n?:{de,en,es},description?,prompt?}` | created project-independent AssetRow |
| `updateAsset` | same | `assetId, {name?,description?,prompt?,name_i18n?,description_i18n?,used_in_shots?}` | updated AssetRow |
| `deleteAsset` | same | `assetId` | `{id}`; archives asset, preserves tries/history |
| `deleteView` | same | `viewId` | `{id}`; clears/archives view, preserves tries/history |
| `setViewImage` | same | `viewId, tryId` | AssetViewRow; accepts own still try, reactivates view, sets asset to review |
| `linkAsset` | same | `projectId, assetId` | ProjectAssetRow (idempotent) |
| `unlinkAsset` | same | `projectId, assetId` | void; asset remains in user library |
| `setShotReference` | same | `{shotId,viewId,position,originalLabel}` | ShotReferenceRow; upserts ordered slot |

Read functions are server-only; mutations are Server Actions with validation and RLS. Existing `createAssetView` reuses a standard view instead of failing on duplicates. Missing labels can be resolved with `setShotReference`. Deletion is archival so production history is not destroyed. `name_i18n`/`description_i18n` carry the supplied de/en/es names and descriptions. New migration: `20261129020001_m2_world_library.sql`.

Validation: confirmed eight characters each with all five standard view rows, 18 imported view images, 72 reference rows across all 31 shots. Integration additionally exercises cross-project linking and cross-user rejection, standard-view initialization, assigning a shot try to a view and RLS on the new tables. Supabase SSR creation now explicitly awaits request-time connection to avoid Next.js 16's asynchronous auth initialization entering prerendering.

## Section 3 — rules, localization and proposals

Rule scopes now support `{all?: boolean, shots?: UUID[], locations?: assetUUID[], characters?: assetUUID[]}`. Referenced asset views determine location/character applicability. A rule mutation invalidates only matching shots; changing its scope invalidates the union of old and new scope, so stills approved under removed constraints are also reviewed. Inactive/draft rules do not invalidate unrelated shots. Parent deletion remains safe.

| Function | File | Parameters | Return |
| --- | --- | --- | --- |
| `createRule` | `lib/rule-actions.ts` | `{projectId?,name,category,severity,prompt_text,check_text,applies_to,name_i18n?,category_i18n?,status?}` | BibleRuleRow (approved by default) |
| `updateRule` | `lib/actions.ts` | `id, patch` | BibleRuleRow; now also accepts i18n fields and explicit shot scopes |
| `deleteRule` | `lib/rule-actions.ts` | `ruleId` | `{id}`, invalidates previously matching stills |
| `listProposals` | `lib/rules.ts` | `projectId?, status='pending'` | RuleProposalRow[] newest first |
| `acceptProposal` | `lib/rule-actions.ts` | `proposalId` | approved BibleRuleRow; atomic and idempotent |
| `editProposal` | same | `proposalId, partialRuleFields` | updated pending RuleProposalRow |
| `rejectProposal` | same | `proposalId` | rejected RuleProposalRow |

All localized fields are `{de,en,es}`. Twelve seed rule names/categories have been translated in place; English prompt/check wording remains untouched. No mockup translation document was present under `docs/`; de/es translations were supplied from the existing seed categories. Existing translations are preserved by `scripts/import-rule-translations.mjs`. Stages 4/5 populate proposals; accepting them is a user action, never automatic.

Migration `20261129030001_m2_rules_proposals.sql` applied. Build and unit tests pass. Live database tests verify narrow scope invalidation, old/new scope union, idempotent acceptance, and rejection of cross-user proposal access. Frontend: use `name_i18n[lang]` / `category_i18n[lang]` with legacy string fallback, and connect proposal actions. Reserved UI files remain untouched.

## Section 4 — writing stages, prompt versions and projects

Eleven verbatim course prompts imported for Juan (seven P1–P7 prompts plus short Director Master, Master v2, Character Sheet, Voice Cloning). Original source text is immutable per version; saving creates the next version. Square-bracket placeholders in writing templates must be non-empty; voice performance tags are intentionally not placeholders. Stage 6 adapts the retained 3-panel course template into five separate single-view prompts through an explicit additional instruction.

The official Anthropic TypeScript SDK streams text; default writing model is `claude-sonnet-5-5`, verified against the live Models API. The supplied key is installed locally and as a protected Vercel variable. `ANTHROPIC_WRITING_MODEL` and `ANTHROPIC_SUPERVISOR_MODEL` are configured in all environments and `.env.example`. A live synthetic streaming call succeeded (43 input / 13 output tokens); project writing was tested using injected deterministic fixture responses, not live generated film content.

| Function | File | Parameters | Return |
| --- | --- | --- | --- |
| `listProjects` | `lib/projects.ts` | `includeArchived=false` | ProjectRow[] |
| `getProjectId` | same | `projectId?: UUID` | accessible active project ID; preferences then oldest active project fallback, no fixed title |
| `createProject` | `lib/project-actions.ts` | `{title,target_length?,language?,aspect_ratio?}` | ProjectRow, selected as active |
| `renameProject` | same | `projectId,title` | ProjectRow |
| `archiveProject` | same | `projectId` | archived ProjectRow, no deletion |
| `selectProject` | same | `projectId` | active project UUID |
| `listPrompts` | `lib/stages.ts` | `stage?: 1..8` | PromptVersionRow[], slug then version descending |
| `savePromptVersion` | `lib/stage-actions.ts` | `{slug,name,stage?,text,placeholders?}` | new immutable PromptVersionRow |
| `listStageRuns` | `lib/stages.ts` | `projectId?` | StageRunRow[] newest first, including history/status/input/output/model/usage |
| `runStage` | same, server-only | `{projectId?,stage,promptVersionId,values: Record<placeholder,string>}, onEvent, provider?` | draft StageRunRow; provider injection exists for tests |
| `editStageRun` | `lib/stage-actions.ts` | `runId, output` | validated draft StageRunRow |
| `approveStage` | same | `runId` | approved StageRunRow, commits downstream data atomically |
| `reopenStage` | same | `runId` | draft StageRunRow, dependent later stages marked outdated |

`POST /api/stages/run` accepts the run input above and streams SSE JSON events: `started {runId}`, `text {text}`, `complete {run}`, `error {code,runId?,placeholder?}`. Authentication/same-origin required. Empty placeholders are rejected before an Anthropic call. Missing upstream approval also blocks generation. Model output must validate against `lib/stage-contract.ts`; malformed/truncated output cannot become approved production data. Run metadata includes exact prompt version and approved parent run IDs.

Approval is the gate: stages 4/5 create reusable assets plus pending rule proposals; stage 6 stores each view prompt; stage 8 upserts shots and real references, archives omitted shot numbers, preserves attempts/history and marks changed existing shots for recheck. Reopening never deletes data. The active-project preference is per user; existing seed/film data remains intact. Frontend should use project title from `listProjects`, not a hardcoded film title.

Validation: 10 unit tests pass. `scripts/test-stages.mts` executes all eight stages against real Supabase with the injected AI provider, checking approval side effects (assets, five views, proposals, shots), idempotent approvals and downstream invalidation; it removes its isolated test account afterward. Production build passes. Writing streams currently run within the 300-second route budget; jobs/polling durability is delivered in section 6. Long or interrupted writing runs retain history and can be rerun; they do not silently approve partial output.

Sources: [Anthropic TypeScript SDK](https://platform.claude.com/docs/en/api/typescript), [streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [model IDs](https://platform.claude.com/docs/en/models/overview).

## Part 5 — Supervisor (delivered)

Uploads enqueue a durable Vercel Workflow; check history survives browser navigation. Claude receives the candidate and named reference images, applicable approved rules and shot framing. Missing/unclear blockers fail; likeness is advisory. Results follow spec section 6 exactly in `tries.supervisor_result`; per-frame results, model usage and cut times are in `check_details`. `pass` waits in `pruefung`, never auto-approves. Failed checks remain rerunnable. Existing uploads are not silently billed/rechecked in bulk.

Clips use ffmpeg for start/middle/end, every planned boundary and detected scene changes (threshold .3, tolerance .3 seconds). Frames are individually checked. Processing uses local ffmpeg during development and isolated Vercel Sandbox in deployment, with only a short-lived object URL. This avoids loading 500 MB into Vercel function memory or its temporary disk. Durable workflow steps are not automatically retried for paid Claude checks. A failed dispatch retains the uploaded try and records `dispatch_failed`.

| Function / endpoint | Parameters | Return |
|---|---|---|
| `rerunCheck`, `lib/supervisor-actions.ts` | `tryId: UUID` | queued/existing active SupervisorRun |
| `readCheckResults`, `lib/supervisor.ts` (server) | `tryId: UUID` | newest-first SupervisorRun[] with status/result/details/error |
| `POST /api/supervisor` | `{tryId}` | 202 + run |
| `GET /api/supervisor?tryId=…` | try UUID | run history |

Frontend: poll history while pending/running; display failed checks and allow rerun. Still failures set `stillStatus=korrigieren`. To preserve the existing clip enum, clip failures use **`clip_review_state=korrigieren`** while `clipStatus=pruefung`; render that new field. Asset failures set `still_status=korrigieren`. User approval is always separate. For bound external images, create a shot try before checking composition; reference images alone do not represent a shot candidate.

Validation: 12 unit tests pass; TypeScript and production build pass. Real local clip compute, workflow dispatch and Vercel Sandbox access have been verified (details below). Vercel Sandbox access/quota and a compatible ffmpeg install are required. Development: `FFMPEG_PATH` optionally overrides `ffmpeg` in PATH. A clip with over 80 distinct sample points is explicitly rejected instead of silently skipping cuts.

Sources: [Anthropic vision](https://platform.claude.com/docs/en/build-with-claude/vision), [Vercel Workflow Next.js integration](https://workflow-sdk.dev/docs/getting-started/next), [Vercel Sandbox SDK](https://vercel.com/docs/sandbox/sdk/javascript), [ffmpeg filters](https://ffmpeg.org/ffmpeg-filters.html).

## Part 6 — Buzzy connection and durable production

OAuth uses Buzzy's published protected-resource and authorization-server metadata, S256 PKCE, one-use ten-minute state bound to the signed-in user, resource indicators and issuer validation. The live server supports client-ID metadata documents and dynamic registration. Preview connections use dynamic registration so Buzzy need not fetch a protected metadata page. Tokens use AES-256-GCM with the user ID as authenticated data, server-only storage and a refresh lock. Refresh failure requires reconnect. Disconnect removes local credentials and pending authorization states (Buzzy does not advertise a revocation endpoint).

Durable jobs use **Vercel Workflow** (`sleep` between polls, persisted steps), and **Vercel Sandbox** for large-media transfer and ffmpeg. This keeps polling beyond function lifetimes and avoids Vercel request/disk limits. Submission is claimed in SQL before the external request; ambiguous submission is never automatically repeated. Images may have up to three budgeted attempts; clips exactly one. Every image retry requires another atomic monthly credit reservation. Default monthly limit is **0**, until Juan sets a limit. Credits are recorded per attempt and try; uncertain/failed external tasks retain their reservation pending reconciliation, rather than pretending the provider refunded them.

| Function (server action unless noted) | Parameters | Return |
|---|---|---|
| `syncModelCatalog`, `lib/production-actions.ts` | none | synced ModelRow[] |
| `listModels`, `lib/models.ts` / `lib/production.ts` (server read) | `kind?: 'image'\|'clip'` | catalog rows with spec/prices/raw/synced_at |
| `quoteGeneration`, `lib/production-actions.ts` | `{projectId, shotId? OR assetViewId? OR blockId?, model, prompt, resolution, aspectRatio, duration?, references?: StoragePath[], maxAttempts?:1..3}` | quoted Job + `maximumCredits`; expires after ten minutes |
| `startGeneration`, same | `jobId, confirmedMaximumCredits` | queued Job + workflow_id; only after showing the quote and explicit user action |
| `quoteCharacterViews`, same | `{projectId,assetId,model,resolution,aspectRatio,references?,maxAttempts?}` | five quotes + summed maximumCredits; uses approved stage-6 prompts; confirm/start each quote |
| `setMonthlyCreditLimit`, same | `projectId, limit:number` | updated Project |
| `listJobs`, `lib/production.ts` (server read) | `projectId?` | newest jobs with tries |
| `creditLedger`, same | `projectId?` | `{entries,limit,used}`; UTC month, spent + reserved |

HTTP: `POST /api/buzzy/connect` → `{url}` (navigate user there); callback → `{status:'connected'}`; `GET /api/buzzy/status` → status/expires_at only; `POST /api/buzzy/disconnect`. No browser-readable tokens. `GET /api/production?view=models|credits|jobs&projectId=…`; `POST /api/production` actions `quote`, `start`, `character`, `syncModels`, `limit`, with the function fields above.

**Frontend handoff:** replace synchronous `imageModels`/`videoModels` with `await listModels()`. Legacy constants remain solely so the reserved existing frontend compiles; no production quote uses them. Display the maximum cost including requested image retries before start, and explain reconnect/needs_juan states.

**External verification limits:** Juan connected successfully. The live `list_model` response contains 41 models; 29 supported image/video entries were imported with exact limits, resolutions and aspect ratios. It contains **no credit prices**. `normalizeCatalog` preserves empty prices, and quotes fail with `price_unavailable`; no invented prices or paid test generations. Public tool schemas confirm image references use `image_urls` (signed Storage URLs), while `upload_file` issues presigned PUT URLs, not file IDs. Submission accepts the documented task ID. Live `get_task` uses `TASK_STATE_*` and `resources`; its complete resource/CDN/credit payload still needs a recorded successful task before adapting the strict polling parser. The existing normalized polling parser is tested with fakes only. Written third-party permission is pending; tool descriptions request confirmation before paid generation and warn that retries charge again.

Variant A uses Anthropic’s MCP connector with a capability-scoped relay at `/api/buzzy/relay`: exact confirmed arguments, one atomic execution claim, cached repeat responses, and no resubmission after an uncertain outcome. Only the requested tool is exposed. The real `list_model` call through this deployed relay succeeded.

Environment: `BUZZY_TOKEN_ENCRYPTION_KEY` (32-byte base64, sensitive), `BUZZY_MEDIA_HOSTS` (verified CDN suffix allowlist), optional `APP_URL` (stable HTTPS origin; otherwise deployment origin), plus Anthropic/Supabase settings. Encryption key is configured in local and all Vercel environments, never committed. Prices older than 24 hours cannot quote. Unknown provider task schemas likewise fail closed. Live generation, refresh rotation, output CDN hosts and real credit accuracy remain unverified.

Sources: [Buzzy resource metadata](https://mcp.buzzy.now/.well-known/oauth-protected-resource/mcp), [Buzzy OAuth metadata](https://api.buzzy.now/.well-known/oauth-authorization-server), [MCP authorization](https://modelcontextprotocol.io/specification/latest/basic/authorization), [Anthropic MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector).

## Part 7 — Video blocks, approvals, final cut and voice text

The nine original `data/blocks.json` blocks are imported without overwriting edits on repeat runs. Split/merge/reorder are transactional; merged blocks and all tries remain as history. Changing a cut range/plan invalidates prior clip approvals. Both continuous and timestamped prompts are generated from shot records. Model duration rules come from the live catalog; short single shots generate at the next supported duration and are trimmed on export. Oversized combined blocks require splitting.

| Function (file) | Parameters | Return |
|---|---|---|
| `listBlocks`, `lib/video.ts` (server read) | `projectId?` | Block[] with derived plan and signed clip tries |
| `splitBlock`, `lib/video-actions.ts` | `projectId,blockId,afterShot` | void |
| `mergeBlocks`, same | `projectId,firstId,secondId` | void; requires adjacent ranges/order |
| `reorderBlocks`, same | `projectId,blockIds: UUID[]` | void; exact permutation of active blocks |
| `configureBlock`, same | `blockId,{model,quality:'draft'\|'final',strategy:'single'\|'combined',promptForm:'continuous'\|'timestamped',references?:StoragePath[],prompt?}` | Block with validated generation_duration, cut_plan and prompt |
| `decideTry`, same | `tryId, 'approved'\|'rejected'` | Try; explicit Juan decision, replaces previous approval on same target |
| `bindImageToShot`, `lib/bind-image-actions.ts` | `shotId,sourceTryId` | new still Try using owned existing image; queues composition/reference check for target shot |
| `createFinalCut`, `lib/video-actions.ts` | `projectId?` | queued MediaExport + workflow_id |
| `listMediaExports`, `lib/video.ts` | `projectId?` | exports with status/error/signedUrl/edlUrl |
| `generateVoiceScript`, `lib/voice-actions.ts` | `projectId?` | `{lines:[{shot,text}],text,promptVersionId,model,usage}`; only tags added, spoken words verified unchanged |

`GET /api/video?projectId=…` lists blocks; `view=exports` lists exports. POST actions: `configure` (`blockId,config`), `split`, `merge`, `reorder`, `decide`, `finalCut`, `voice`, with the above fields. No ElevenLabs call.

Final cut requires an explicitly approved clip for every active shot, with a verified sufficient duration from its clip check. Single-shot clips take precedence over approved blocks. ffmpeg trims in film order, hard-cuts, normalizes to 1080p/24fps/H.264 + stereo AAC, preserves source audio and inserts silence for silent sources. It stores a private MP4 and EDL CSV. No partial film is silently exported if a shot is missing. Block reordering affects the work queue; final film order remains shot number.

Validation: real local ffmpeg test generated a two-color clip, detected the actual 1.5-second cut, extracted deduplicated start/middle/end/planned frames and assembled two trimmed segments into a playable 1080p MP4 with audio. Unit tests cover discrete duration rounding, oversized blocks, prompt forms and EDL offsets. The full 31-shot cut awaits real approved clips. Sandbox render timeout is five minutes; failed renders are shown explicitly. Vercel Sandbox access and ffmpeg installation/execution were verified separately.

## Part 8 — Exports

`GET /api/exports` now accepts `format=txt|pdf|csv|xlsx|zip` and optional `projectId`. Text/PDF require `shots=1,2,3` and reject missing shot numbers. CSV/XLSX contain the full active shot table; PDF has pagination and an embedded Unicode font for de/en/es. XLSX retains numeric cells and stores formula-like text as literal strings. ZIP streams project shots/CSV, all prompt versions, stage runs, rules, blocks and explicitly approved stills/clips, with a media manifest. Large clips are streamed one at a time rather than buffered; ZIP64 is enabled. Disconnect cancels the archive. The download route has a five-minute runtime limit; exceptionally large packages can exceed it and fail rather than omit files.

| Function / file | Parameters | Return |
|---|---|---|
| `plannerPdf`, `lib/export-formats.ts` | `shots: ExportShot[]` | `Promise<Uint8Array>` PDF |
| `shotTableXlsx`, same | `shots: Record<string,unknown>[]` | `Promise<Uint8Array>` workbook |
| `projectPackage`, `lib/project-package.ts` (authenticated server) | `projectId?: UUID` | `Promise<ReadableStream<Uint8Array>>` ZIP |
| Existing `plannerExcerpt`, `shotTableCsv`, `lib/exports.ts` | shot arrays | text / CSV |

Validation: PDF for shots 1–4 rendered and visually inspected (two pages, readable margins and pagination). XLSX round-trip preserved Unicode, numeric values and literal `=SUM(...)` text without a formula. Extended real-Supabase integration tested block edits, cross-owner denial, simultaneous monthly credit reservations, one job submission, generated media storage, injected supervisor, explicit approval, spent ledger and inaccessible OAuth tables. These tests use isolated temporary accounts and no paid provider calls. A workflow compiler issue with same-line directives was corrected; all workflow/step directives now start on their own line.

Sources: [pdf-lib](https://pdf-lib.js.org/docs/api/classes/pdfdocument), [ExcelJS](https://github.com/exceljs/exceljs), [Archiver](https://www.archiverjs.com/docs/quickstart/). Noto Sans font is bundled under its included OFL license.

## Final verification and follow-up fixes

- Live Vercel Sandbox authentication and installation/execution of ffmpeg 7.0.2 succeeded in Juan's project. Sandbox was stopped after the smoke test.
- A real Anthropic vision response on a synthetic solid-color image is recorded in `tests/fixtures/supervisor-recording.json` and replayed in tests. The model correctly returned `unclear`; no film assets or secrets are in that recording. The live Buzzy model response is recorded in `tests/fixtures/buzzy-models-recording.json`; generation fixtures remain synthetic.
- The local production server dispatched real durable Supervisor workflows. Its test-only invalid Anthropic key caused the expected stored failure without paid calls; retry state and workflow error handling were observed.
- `GET /api/buzzy/connect?lang=de|en|es` is now an unstyled authenticated connection page with all three translations in backend-owned `lib/i18n/*.json`. The form performs the existing POST. Dynamic registration is preferred on Vercel previews because authorization servers cannot fetch a protected preview's metadata document. Callback origin is bound to the allowed deployment/branch origin, preserving the user's login cookie.
- Images default to three maximum attempts when omitted; clips default to one. `setViewImage` now also creates a target-view try and queues its check. Checks stuck beyond 15 minutes can be explicitly rerun.
- Rule/reference edits increment a shot review revision; an old in-flight check cannot clear a newer recheck requirement. Unique approved-try indexes prevent concurrent double selections.

Latest HTTP integration passed: all three login languages, refresh, >4 MiB TUS, PDF, XLSX, ZIP containing an approved image, private storage, CSRF and tenant isolation. Reserved frontend files remain unchanged.


## Added task: password-reset mail and current integration

Claude added section 10 to the task while working on the frontend. Hosted Supabase now has the production Site URL, production/branch-preview/local callback allowlist and a token-hash recovery template through `/api/auth/confirm`. Supabase exposes one recovery template; it includes German, English and Spanish text and preserves the requested locale through `.RedirectTo`. `scripts/configure-auth-mail.mjs` applies this configuration reproducibly without printing credentials. Custom Hostinger SMTP is configured for `juan@yufluence.com` at `smtp.hostinger.com:465` with SSL, following [Hostinger documentation](https://www.hostinger.com/support/1575756-how-to-get-email-account-configuration-details-for-hostinger-email/). SMTP authentication succeeded without sending a message. The password is stored only in ignored local configuration and hosted Supabase Auth settings. Actual inbox delivery has not been tested.

The browser integration verifies a generated one-time recovery token, Spanish account redirect, password change without JavaScript, old password rejection and rejection of the reused token. The permanent Juan password was not changed by these tests.

The existing frontend's `updateShot(..., {stillStatus:'frei'})` now also approves its latest still try, so its approved images are included in ZIP exports; marking it for correction rejects that try. New production controls should call `decideTry(tryId, decision)` to choose a particular attempt. Buzzy's connection GET now redirects missing sessions to the locale login rather than showing raw unauthorized JSON.

Dependency review: a compatible Zod override removes the six high-severity transitive findings introduced through Sandbox/Workflow. `npm audit` still reports 21 moderate transitive findings (minimatch/uuid chains); npm proposes major downgrades that would change runtime APIs. Those have not been forced. Build, unit tests and live-database/media tests pass with the compatible override.


### Exact-call enforcement

`buzzy_relay_calls` is server-only. Each MCP request gets a random, 15-minute bearer capability whose hash is stored with its user, single allowed tool and exact expected input. `tools/list` exposes only that tool. Changed model, prompt, resolution, duration or references are rejected **before** any Buzzy call. An atomic claim prevents concurrent duplicate submissions; completed responses are replayed from storage. A network ambiguity remains blocked rather than retried. Live-Supabase tests verified modified-argument rejection, two concurrent calls forwarding exactly once, cached replay and inaccessible capability rows.

Vercel's supported automation bypass is configured so Anthropic can reach this authenticated relay on protected previews. Deployment protection remains enabled; the relay still requires its independent exact-call bearer. The system environment `VERCEL_AUTOMATION_BYPASS_SECRET` is injected by Vercel and used only in the server-to-Anthropic MCP URL, never browser output or PR text. Optional `BUZZY_RELAY_ORIGIN` selects a deployed origin; normally the current deployment is used. Local development needs a reachable deployed relay for real MCP calls.

The Buzzy connection form's CSP explicitly allows redirects to Buzzy's advertised authorization hosts. Missing app sessions redirect to login. Real OAuth completion and token exchange succeeded.

Claude’s latest frontend integration for parts 6–8 (`6cf8d45`) is now merged as well: Production, cost-confirmed generation, live catalog, video blocks/approvals/final-cut controls and PDF/XLSX/ZIP links. Build passes against that combined state. Additional integration tests prove three retained image attempts and ledger entries, a hard stop after the third fix, and no automatic clip retry. Buzzy dynamic client registration and PKCE setup were also live-verified successfully; user authorization/token exchange subsequently succeeded.

## Part 11 — Juan-maintained prices (Weg A)
`model_prices` is initially empty and isolated per user with RLS. Catalog refresh never changes manual prices. No approximate observed price was seeded. Quotes join manual rates by model/resolution and remain blocked when missing. Each job keeps its original quote even if a rate is later edited.

Frontend contracts in `lib/prices.ts`: `listPrices(): Promise<Price[]>`; `setPrice(model: string, resolution: string, credits: number, per: 'generation' | 'second'): Promise<Price>`. Price includes user_id, model, resolution, credits, per, updated_at. Inputs must match an owned catalog model/resolution; image rates must be per generation. GET `/api/production?view=prices`; POST `/api/production` with `{action:'setPrice',model,resolution,credits,per}`. Existing catalog reads now include these prices. Claude can wire the Production price editor to these endpoints; frontend files remain his responsibility.

`listJobs()` and the default production GET expose each try's `quotedCredits`, nullable `actualCredits`, and nullable `creditDifference` (actual minus quote). Unknown actual spend stays null, never represented as a measured quote. The runner records provider-reported credits when present. Live Buzzy task resource/credit schema verification remains outstanding as described above.

## Voices via Buzzy

See [M2_VOICES.md](./M2_VOICES.md) for voice selection, quote/batch contracts, API actions, schema fields, clip audio ordering and final-cut voiceover. Live Buzzy voice catalog verified; no paid generation during development. Speech review explicitly requires human listening because the existing supervisor receives frames only.
