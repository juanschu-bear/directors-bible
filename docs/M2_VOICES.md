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
