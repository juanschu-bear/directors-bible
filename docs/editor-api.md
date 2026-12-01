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
