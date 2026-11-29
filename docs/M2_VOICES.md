# Buzzy voices and clip audio

Implemented on backend-m2, Supabase **directors-bible (hlhxsuvtfyctyjdcyvaw)**, migration `20261129100001_m2_voices`. No paid generation was started during implementation.

## Frontend contracts

All functions below are server actions in `lib/voice-production.ts`, authenticated and owner-scoped.

| Function | Parameters | Return |
|---|---|---|
| listVoices | provider: 'elevenlabs' | `{voiceId,name,previewUrl: string|null,labels: Record<string,unknown>}[]` |
| setAssetVoice | assetId, `{provider:'elevenlabs',voiceId,name,previewUrl?}` | updated asset |
| setShotSpeaker | shotId, assetId | updated shot |
| quoteVoiceLine | `{projectId,shotId,model:'eleven_v4'}` | production job plus `maximumCredits,priceKnown` |
| quoteAllVoiceLines | `{projectId,model:'eleven_v4'}` | `{quotes:[{no,...job,maximumCredits,priceKnown}],skipped:[{no,reason}],maximumCredits}` |

GET `/api/production?view=voices&provider=elevenlabs` reads voices. POST actions `setAssetVoice` (assetId, voice object), `setShotSpeaker` (shotId, assetId), `quoteVoiceLine`, `quoteAllVoiceLines` use the parameters above. Starting remains the existing `start` action with jobId and confirmedMaximumCredits. Voice jobs have exactly one attempt and require manual approval via `decideTry`. `complete` means stored, not approved.

Voice pricing: setPrice(model, **'voice'**, credits, **'generation'**) specifies a manually entered per-line rate. Empty by default; voice quotes require this rate. No per-second estimate is fabricated before the spoken duration is known. Text comes from shots.vo with surrounding quotes and the optional closing-voiceover prefix removed. Missing speakers/voices/prices are reported in `skipped`.

## Fields

- assets: `voice_provider`, `voice_id`, `voice_name`, `voice_preview_url` (nullable).
- shots: `speaker_asset_id` (nullable, composite owner-bound FK). Shots 9/12/15/16 assigned to the requested characters; actions updated in DB and seed. Shot 31 remains off-screen; assign its narrator explicitly before quoting it.
- tries: `kind='voice'`, shot_id, private file_path; existing signed-media readers and approval apply. Voice approval does not change still/clip status.
- video_blocks: nullable `resolution`, overrides the quote resolution. `configureBlock` accepts resolution.
- modelSpec: `kind='voice'`, `provider`, `maxAudios`, `maxVideos`; voice models have empty resolutions/aspectRatios. listModels/catalog accept voice.
- generationInput: `audio: string[]` of owned Storage paths. Clip submission sends signed `audio_urls`. For block quotes, approved dialogue tracks are selected in shot order; shot 31 is excluded. Missing approved tracks and models without audio support are blocked; batch quotes return the skip reason. configureBlock adds lip-sync direction for approved tracks.

## Rendering and review

The durable runner uses generate_audio via the same exact-call Anthropic MCP relay, polls get_task, stores MP3/WAV/M4A in private storage and creates a pending voice try. Model limits and tool schemas were read live; list_voices actually returns `{voice_list,total}`, now normalized. Seven speech models imported alongside 29 image/video models.

Final cut retains clip audio and mixes the approved shot-31 voiceover at its timeline offset. A closing line without an approved voiceover blocks final export. Existing clip audio is not replaced.

Supervisor adds a `speech` check for dialogue clips: assigned speaker, complete line, nobody else speaking, no music and lip sync. **Current Claude supervisor is frame-only, so this check explicitly returns unclear and requires Juan's listening review. It does not claim an automated audio assessment.**

Validation: typecheck/build, unit tests for live voice response shape/audio MIME/credits/audio limits/lip-sync prompts/text cleanup, live Supabase tests for one submission/no retry/RLS/approval isolation, and real ffmpeg delayed voiceover test. Paid ElevenLabs generation and a real lip-sync video remain untested; no voice was selected for Juan automatically.

## Own ElevenLabs account (direct API)

Account keys use the existing BUZZY_TOKEN_ENCRYPTION_KEY with a separate `elevenlabs:<userId>` encryption context. `elevenlabs_connections` is server-only with RLS and no browser table privileges. No plaintext keys are returned or logged. Connect validates via `/v2/voices?page_size=1` before replacing any stored key; invalid replacement leaves the existing key intact.

Server actions (`lib/elevenlabs-actions.ts`):
- `connectElevenLabs({apiKey})` → `{connected:true,keyHint}` (last four characters).
- `disconnectElevenLabs()` → `{connected:false,keyHint:null}`.
- `voiceAccount()` → `{connected:boolean,keyHint:string|null}`.

API: POST `/api/production` actions `connectElevenLabs` with apiKey, `disconnectElevenLabs` without parameters; GET `view=voiceAccount`. Same-origin/auth checks remain required. GET `view=voices&provider=elevenlabs&source=account&search=...` uses `/v2/voices`, follows all next_page_token pages server-side and returns `{voiceId,name,previewUrl,description,labels,category}[]`. Missing source or `source=buzzy` keeps the Buzzy catalog. `listVoices(provider,source?,search?)` is the corresponding server action.

`setAssetVoice(assetId,{provider,voiceId,name,previewUrl?,source?})` stores source `account` or `buzzy` (default). Existing assets are backfilled with buzzy. Assets return `voice_source`; `listVoiceLines` returns `voiceSource` for each speaker. The frontend can display the account source without displaying any credential.

Account quotes snapshot `voice_source='account'`, voiceId, exact cleaned text and `character_count` (Unicode code points). They require a connected account but no Buzzy connection/catalog/price. Buzzy credits and maximumCredits are zero; this does **not** mean ElevenLabs usage is free. `startGeneration` still requires confirmation. Exactly one attempt: a queued-to-submitting claim precedes the direct POST `/v1/text-to-speech/{voice_id}` with `{text,model_id:'eleven_v4'}` and MP3 output. The file goes to private production-media and the pending voice try has `source='elevenlabs'`. Shot 31 uses the same route. Retries after uncertain provider/storage outcomes are never automatic.

Errors in API `{error:code}` and job `error`:
- `elevenlabs_not_connected` (HTTP 400)
- `elevenlabs_key_invalid` (401)
- `elevenlabs_quota` (provider payment/quota status)
- `elevenlabs_voice_unavailable` (missing/incompatible voice)
- `elevenlabs_failed` (other failures)

Job `provider_status` retains the HTTP status (502 for transport failures; 500 for internal storage failure). Provider response text is not exposed. Status/errors and `character_count` are available through listJobs / production GET. Wrong/incompatible voices are reported by the TTS endpoint rather than silently substituted.

Migrations `20261129110001_elevenlabs_account` and `20261129110002_elevenlabs_try_source` applied to directors-bible (hlhxsuvtfyctyjdcyvaw). Tests mock ElevenLabs: key validation, failed replacement, encryption/private storage, paginated voices, exact speech payload, five error codes, account/Buzzy routing and one submission. The live key/voice/generation/listening test remains pending: Juan enters his own key in Claude's account UI when available. No real ElevenLabs request or paid speech was made in these tests.

Official references: [authentication](https://elevenlabs.io/docs/api-reference/authentication), [v2 voices](https://elevenlabs.io/docs/api-reference/voices/search), [speech conversion](https://elevenlabs.io/docs/api-reference/text-to-speech/convert), [models](https://elevenlabs.io/docs/overview/models). No deprecated v1 voices endpoint is used.

Validation status for own-account delivery: 28 unit tests and live-Supabase integration pass; production build and TypeScript pass. Repository lint reports an existing frontend `react-hooks/set-state-in-effect` error at `components/VoiceCast.tsx:37`, plus warnings. That frontend-owned file was not edited in this backend change.

## ElevenLabs public voice library

`GET /api/production?view=voiceLibrary` calls the authenticated shared-library endpoint using the connected account key. Supported filters: `search`, `language`, `gender`, `age`, `accent`, `locale`, `category` (professional/famous/high_quality), repeated `use_cases` and `descriptives`, `featured`, `min_notice_period_days`, `include_custom_rates`, `include_live_moderated`, `reader_app_enabled`, `owner_id`, `sort` (created_date/usage_character_count_1y/trending/cloned_by_count), `page` (zero-based, default 0), and `pageSize` (1–100, default 30, forwarded as page_size). Booleans use `true`/`false`. Unknown parameters are rejected. Each request loads one library page, not the entire library.

Response: `{voices:[{voiceId,publicOwnerId,name,description,previewUrl,labels:{gender,age,accent,language,descriptive,use_case},category,inAccount}],hasMore,total}`. Missing optional label values and preview/category are null; missing description is empty. `inAccount` compares against all `/v2/voices` account pages, including original voice/owner metadata for copies with changed IDs. The UI plays previewUrl directly and requests the next page when needed.

POST `/api/production` `{action:'addLibraryVoice',publicOwnerId,voiceId,name}` returns `{voiceId,name}` using the ID returned by ElevenLabs. An existing account voice returns its current `{voiceId,name,already:true}` without a POST or renaming it. After adding, reload the account catalog. Server actions in `lib/elevenlabs-actions.ts`: `voiceLibrary(filters)` and `addLibraryVoice({publicOwnerId,voiceId,name})`. The provider add request sends only `{new_name:name}`; there is no automatic retry. Concurrent independent add requests are not globally serialized; the existing check always reads the latest account list before adding.

New stable errors: `elevenlabs_rate_limited` (429), `elevenlabs_voice_limit` (no free voice slots), `elevenlabs_voice_not_shareable` (sharing unavailable). Existing account/key/quota/failed codes remain. Error bodies never include upstream text or credentials.

The server atomically reserves `min(600,1+floor(page*pageSize/50))` tokens per request in a rolling 60-second Supabase window, max 600 per user. Parallel workers share the budget. Refused requests never reach the provider; provider 429 also maps to rate_limited (usage elsewhere in ElevenLabs can consume additional provider budget). No automatic retry/backoff loop. The server-only `consume_voice_library` RPC and request table were applied in migration `20261129120001_voice_library_limit` to directors-bible (hlhxsuvtfyctyjdcyvaw).

**Key permissions for Claude’s connection UI:** enable **Voices: Read** for account/library listing and **Voices: Write** for adding library voices. Speech generation separately needs Text to Speech access. Existing read-only keys must be replaced or granted write access before adding.

Validation: mocked ElevenLabs tests cover filters, pagination, token cost, account copies, successful add, already-present/no POST and all three new errors. Live-Supabase integration checks concurrent budget reservations and browser access denial. No voice was added to Juan’s real account during development.

Official docs checked: [shared library filters](https://elevenlabs.io/docs/api-reference/voices/voice-library/get-shared), [add shared voice](https://elevenlabs.io/docs/api-reference/voices/voice-library/share) (the task's old add-sharing-voice URL has moved), [rate-limit changelog](https://elevenlabs.io/docs/changelog/2026/11/23).
