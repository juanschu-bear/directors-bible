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
