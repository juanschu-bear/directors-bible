# M2 backend delivery

Branch `backend-m2`, based on `frontend-m1`; target `frontend-m1`. Supabase project: **directors-bible (hlhxsuvtfyctyjdcyvaw)**. Each section is committed and pushed independently. Sections 2–8 remain in progress until explicitly recorded below.

## Section 1 — direct media uploads

`uploadImage(file: File, target: { shotId?: UUID, assetViewId?: UUID }): Promise<UploadedTry>` in `lib/upload-client.ts` retains its M1 signature. `uploadClip(file: File, target: { shotId?: UUID, blockId?: UUID }): Promise<UploadedTry>` adds clips. Exactly one target is required. `UploadedTry` is a database try row plus `signedUrl: string | null` and `thumbnailUrl: string | null`.

Bytes go browser → Supabase Storage using signed, resumable TUS uploads (6 MiB chunks), not through a Vercel function. PNG/JPEG/WebP: 30 MiB. MP4/MOV/WebM: 500 MiB. `POST /api/uploads/sign` accepts `{kind: 'still'|'clip', contentType, size, shotId?, assetViewId?, blockId?}` and returns `{uploadId,path,token,signedUploadUrl,bucket,resumableEndpoint}`. `POST /api/uploads/complete` accepts `{uploadId}` and returns `UploadedTry`. Both require a session and same-origin request. Server-only equivalents: `beginUpload(input)` and `completeUpload(uploadId)` in `lib/direct-uploads.ts`.

Completion independently verifies target ownership, expiry, storage size/type and file signature. Sharp decodes stills and creates a stored WebP thumbnail, max 512px. Metadata, target status and try history commit atomically; repeated completion returns the same try. Image decode has a 100-megapixel limit. Clips are read using Range for header verification; complete decode/frame inspection comes in section 5. The authenticated storage object path is immutable. Upload tokens expire; unfinished intents expire after 24 hours. Abandoned objects are not currently automatically removed (runner cleanup in section 6).

`listShots()` now signs the stored thumbnail where present, with original-image fallback for M1 records. `video_blocks` identities are introduced for clip targets; the complete block editor/seed comes in section 7. Legacy `POST /api/uploads` stays compatible for small M1 clients.

Environment: `SUPABASE_SERVICE_ROLE_KEY` is now required **server-only** and has been installed as a protected variable in Vercel Preview/Production (encrypted in Development). No server credential is returned to the browser. Supabase global and bucket limits are 500 MiB. Migration: `20261129010001_m2_direct_uploads.sql`.

**Claude handoff:** `components/UploadDrop.tsx` still has its own 4 MiB precheck; replace it with imported `IMAGE_LIMIT` from `lib/direct-upload-validation.ts`, and update the existing upload size texts in de/en/es to 30 MiB. The reserved frontend files were not edited. The helper itself already supports the new limit. Add a clip input/drop calling `uploadClip` (500 MiB).

Official references: [signed uploads](https://supabase.com/docs/reference/javascript/storage-from-createsigneduploadurl), [resumable/presigned uploads](https://supabase.com/docs/guides/storage/uploads/resumable-uploads), [Sharp resizing](https://sharp.pixelplumbing.com/api-resize/).

Validation for section 1: production build passed; 7 unit tests passed; live Supabase/Chromium integration passed including a 6.7 MB signed TUS upload, thumbnail dimensions, repeat completion returning the same try, oversize rejection, closed signup and tenant isolation. The maximum 500 MiB transfer has not been bandwidth-tested. No generation credits were spent.
