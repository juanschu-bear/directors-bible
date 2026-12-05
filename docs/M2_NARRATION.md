# Film narration backend

Based on frontend-m1 b7a9fe2, branch codex/narration. Supabase directors-bible (hlhxsuvtfyctyjdcyvaw). Runs named **narration lines**. The requested migration version 20261129120001 was already deployed for library limiting, so narration uses 20261129130001 plus 20261129130002. The existing library migration is included unchanged to keep migration history consistent.

## Frontend contracts

`lib/narration.ts` (server-only):
- `listNarration(projectId?: string)` → ordered `{id,position,shotFrom,shotTo,text,speakerId,voiceSource,running,failed,takes:[{id,decision,createdAt}]}[]`.

`lib/narration-actions.ts` (server actions):
- `saveNarration(projectId: string, lines: {id?: string,shotFrom:number,shotTo:number,text:string,speakerId:string|null}[])` → listNarration result. Array order defines positions; empty array clears the list. Send existing IDs on edits. Without an ID an unchanged text is matched to its existing row, otherwise a new row is created. IDs must belong to the project. Replacement is one database transaction. Existing unchanged rows retain recordings; changing text or speaker revokes approved recordings and quoted jobs. Removed rows and dependent attempts/jobs are deleted. Editing/replacing while narration jobs run is refused with `narration_running`.
- `quoteNarrationLine(projectId: string,lineId: string,model='eleven_v4')` → a quoted production job plus `maximumCredits,priceKnown`; character_count is included. No provider generation runs.
- `quoteAllNarration(projectId: string,model='eleven_v4')` → `{quotes:[{position,...job,maximumCredits,priceKnown}],skipped:[{position,reason}],maximumCredits}`. Approved/running lines are not quoted.
- `startNarrationLine(jobId: string,confirmedMaximumCredits: number)` → started job (same convention as existing voice jobs). Starts the existing quote, never creates a duplicate quote.
- `startAllNarration(jobs: {jobId:string,confirmedMaximumCredits:number}[])` → `{started,failed:[{jobId,reason}]}`. Explicit confirmation per quote, maximum 200.
- Existing `decideTry(tryId,'approved'|'rejected')` / API decide supports narration. Only one take per line can be approved; an old text cannot be approved after an edit.

GET `/api/production?view=narration&projectId=...`; POST action names match the actions above (`lines`, `projectId`, `lineId`, `model`, `jobId`, `confirmedMaximumCredits`, or `jobs` as applicable). `/api/takes?id=<tryId>` already resolves all owned kinds and serves narration unchanged via a fresh private redirect.

## Voice source and generation

Narration uses Eleven v4. The Long Table specifically requires the builder’s account voice (`narration_account_required` if its source is Buzzy); other projects may use their speaker's account/Buzzy source. Missing speaker/voice/account returns the existing voice errors. Account jobs have zero Buzzy credits and track characters; Buzzy uses the existing per-line price. Each job is constrained to one attempt and uses the same atomic submission claim. No automatic retries. Completed recordings remain pending until approved. narration is separate from shots.vo and never sent as audio_urls to video generation.

## Handoff and assembly

- buzzyAudioLinks appends a separate NARRATION section only for approved takes, with line number, shot range, exact text and 24-hour download URL. It also works when there are no approved dialogue takes.
- The all-block ZIP includes `Ton/Erzaehlung_NN_Shots_AA-BB.ext`; the readme explains assembly-only use. Individual block prompts do not receive narration.
- filmPlan includes all narration lines and explicitly prohibits placing narration into clip prompts.
- Internal final-cut rendering mixes approved narration at the beginning of its first shot, retains original clip sound and the closing shot-31 voiceover. Every line needs an approved take. It rejects recordings that exceed their shot window or overlap another narration/on-camera dialogue interval; it never cuts or speeds up speech to conceal a timing conflict. Dialogue protection conservatively covers the whole dialogue shot. Adjust narration text/range or film timing before rendering again.

## Seed and validation

`scripts/seed-narration.ts` seeds the eight supplied lines and the builder speaker only in The Long Table. Run with `node --env-file=.env.local --import tsx scripts/seed-narration.ts`. Executed successfully; a second run preserved existing lines. No paid speech was generated and no voice assignment was changed.

`RUN_NARRATION_DB_TEST=1 npm test` includes the live-Supabase isolated-account narration test: ID/take preservation, edit invalidation, stale approval rejection, account/Buzzy single-call execution, retry constraint and running-edit protection. Normal npm test runs pure format tests and skips the DB-dependent case. ffmpeg tests cover timed narration and rejection of overlap with dialogue. No real narrator recording or full-film final cut has been produced yet.
