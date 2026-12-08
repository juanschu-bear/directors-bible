# Editor access (cut and gallery)

The editor cuts versions outside the browser and delivers them to the gallery. It cannot sign in, so it shows 1 key.

## Server variables (protected, never in the repository)

- `EDITOR_API_KEY`: at least 32 characters, random.
- `EDITOR_USER_ID`: the user the key acts for (uuid from Supabase Auth).

Without both, every editor route answers `503 editor_not_configured`.

## Routes

All take `Authorization: Bearer <EDITOR_API_KEY>`.

| Route | What it does |
|---|---|
| `GET /api/editor/material` | The user's projects. |
| `GET /api/editor/material?project=<id>` | Approved clips, voices, narration and music of 1 project, plus every version with an open correction (note, cut plan, link). Links work for 1 hour. |
| `POST /api/editor/variants` | Writes down a version and returns 1 upload link for the film and 1 for its preview image. Body: `projectId`, `title`, `hook`, `duration`, `width`, `height`, `subtitles`, `musicId`, `musicLabel`, `plan`, `contentType`, `size`, `thumbType`, `replaces`. |
| `POST /api/editor/variants/complete` | Body: `id`. Checks the uploaded film and shows the version in the gallery as new. A version with `replaces` takes the place of the one it corrects. |

Upload: `PUT` the file to `signedUrl` with its `Content-Type`.

## The same access, served by Supabase

Requests from data centres are stopped by a bot check in front of the web app, so the editor uses the Edge Function `editor` instead (`supabase/functions/editor`). It does the same work with the same key and needs no browser.

- Deploy it in the Supabase project `directors-bible` with **Verify JWT off**; the function checks its own key.
- Secrets: `EDITOR_API_KEY`, `EDITOR_USER_ID`.
- `GET  https://<ref>.supabase.co/functions/v1/editor` and `?project=<id>`
- `POST https://<ref>.supabase.co/functions/v1/editor` with `{"action":"begin", …}` or `{"action":"complete","id":"…"}`

## Director's Cut: reporting a cut while it happens

The same function takes 4 more actions. The page `/[lang]/cut` shows a running session live and every finished one as a playback.

| Action | Body | Answer |
| --- | --- | --- |
| `cut_begin` | `projectId`, `title` | `id`, `startedAt`. An older session of the project that still says "live" is closed as interrupted. |
| `cut_frame` | `sessionId`, `contentType` (`image/jpeg` or `image/webp`), `size` (up to 600 KB) | `path`, `signedUrl` for 1 `PUT`. Events point at `path`. |
| `cut_events` | `sessionId`, `events` (1 to 60), each `{step, kind, data, t?}` | `seq` of the last stored event |
| `cut_end` | `sessionId`, `status` (`done` or `stopped`), `variantId?` | `id`, `status` |

Steps: `material`, `listen`, `select`, `pauses`, `timeline`, `music`, `check`, `deliver`.

Kinds and their data (see `lib/cut-events.ts`, which folds them into the picture; an unknown kind only moves the step):
`log {text}` · `clips {items:[{key,frame}]}` · `voice {peaks,duration}` · `sentences {items:[{t,text}]}` · `gaps {items:[[from,to]]}` (may come 1 pause at a time, each call adds) · `gap_cut {i}` (1 pause cut out, by its place in `gaps`) · `use {items:[{i,use}]}` (0 dropped, 1 kept, 2 opening) · `tighten {removed}` · `timeline {duration}` · `place {lane:'pic'|'sound'|'voice',at,dur,frame?,card?,clip?}` (`clip` is the key of the clip in the film store, so it flies from there to the table) · `trim {index,at?,dur?,beat?}` (1 picture gets a new start or length; `beat` when it was set onto the beat) · `music {name,example?,bpm?}` · `mix {points:[[t,level]]}` · `mix_point {t,level}` (1 more point of the level, so the curve grows while it is set) · `move {from,to,db,why}` · `caption {at,text,behind?}` (`text` as 1 string or 1 per language) (a caption set into the film; `behind` when it sits behind a person) · `fx {at,label}` (a sound effect) · `snap {}` · `peak {t,label}` · `loudness {lufs,target}` · `sheet {frames}` · `flag {i,ok,frame?}` · `replace {index,frame?,ok?}` · `frame {frame?,card?}` · `play {frames}` · `deliver {variantId,title,duration,format,frame}`.

Report every single step, not the result of a pass: 1 event per clip, per pause, per trim, per point of the level. The playback runs at 3 paces (real time, fast, turbo), and the table only moves as much as the cut reported. Once the film exists, the monitor of a playback shows the film itself at the second the table works on.

Text (`text`, `why`, `label`, `name`) is 1 string or `{de,en,es}`. A picture must lie in the session's own folder, anything else is refused.

## Material folders and spoken takes

`GET ?project=<id>` now also returns `folder` on every entry of `uploads` (empty when a clip is not sorted yet) and a list `takes`: recordings made in the voice studio, each with `id`, `folder`, `voice`, `model`, `text`, `created_at` and a signed `url`.
