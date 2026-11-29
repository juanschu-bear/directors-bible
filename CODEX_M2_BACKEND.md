# Director's Bible: Codex job M2 (complete the backend)

Repo: https://github.com/juanschu-bear/directors-bible. Start from branch `frontend-m1` (it contains your merged `backend-m1` plus Claude's connected frontend). Work on `backend-m2`, pull request to `frontend-m1`.
Read `AGENTS.md`, `docs/M1_BACKEND.md` and `docs/Directors_Bible_Spec_v0.5.md` first. Claude builds design and frontend; this job is backend. Frontend files (`app/globals.css`, pages and components under `app/[lang]` and `components/`, `app/[lang]/dictionaries/*.json`) belong to Claude; deliver working unstyled routes where a new route is needed and put new texts in all 3 dictionaries.
For every library or service: read the official documentation first and follow it. Name the Supabase project in every SQL and give every run a unique name. Set all environment variables in Vercel and `.env.example`. Run all migrations and imports yourself.

Goal: the whole platform from the spec works end to end. Juan wants to produce his film "The Long Table" (31 shots, 90.5 s) through it.

## 1. Uploads without the 4 MiB limit
- Upload images and clips directly from the browser to Supabase Storage with signed upload URLs (official Supabase docs), then record the try. Images up to 30 MB (PNG, JPEG, WebP), clips up to 500 MB (MP4, MOV, WebM).
- Keep `uploadImage(file, target)` in `lib/upload-client.ts` with the same signature, add `uploadClip(file, { shotId?: string, blockId?: string })`.
- Generate and store a small thumbnail per image, return `thumbnailUrl` and `signedUrl`.

## 2. World and character library
- Import `data/world.json` into `assets` and `asset_views` (locations, characters, props, with the listed names in de, en, es and the "used in shots" lists). The preview images in `public/img/world/` are the first view images.
- Characters are a reusable library: an asset can belong to the user without a project and be linked to several projects (`project_assets`). 
- Functions: update and delete asset, delete view, set a view's image from an upload or from an existing try, link and unlink an asset to a project, list library assets.
- Per character the 5 standard views (front, side, back, full body, face close-up) exist as rows from creation, so the UI can show which are missing.
- `shots.attach` becomes a real relation: `shot_references` (shot, asset view, order). Migrate the existing text names (`Pic_1_new`, `Woman_1`, `Man`, ...) to assets and keep the original label.

## 3. Story Bible
- `createRule`, `deleteRule`, name and category in de, en, es (`name_i18n`, `category_i18n`; seed the German and Spanish names from the mockup texts in `docs/` where they exist).
- Fine-grained recheck: a rule change marks only the shots it applies to.
- Rule proposals: table and functions (`listProposals`, `acceptProposal`, `editProposal`, `rejectProposal`). Proposals are created by stages 4 and 5 below.

## 4. Writing stages 1 to 8 (Claude API)
- Prompt library in the database: stage, name, text, placeholders, versions. Seed with the course prompts from `docs/Directors_Bible_Prompt_Library_v0.1.md`, and from `docs/Course_Prompt_Templates.txt` the Director Master Prompt (short), MASTER PROMPT v2, Character Sheet and Voice Cloning prompts. `data/master_prompt.json` is the short master prompt already used by the Video page.
- Stage runs with the official Anthropic TypeScript SDK: idea and 5 directions, treatment, script, environments, characters and assets, character sheets, gap analysis, shot plan. Each run stores input, prompt version, output, status (draft, approved, outdated). Approving a stage feeds the next one. Re-opening a stage marks dependent stages outdated and deletes nothing. A prompt never runs with an empty placeholder.
- Stage 8 writes the `shots` rows. Stage 4 and 5 create assets and rule proposals.
- Streaming responses to the UI. Multiple projects: create, rename, archive, select the active project (replace the fixed title lookup in `getProjectId`).
- `ANTHROPIC_API_KEY`: ask Juan for it in chat and set it in Vercel.

## 5. Supervisor (Claude API with image input)
- After every still upload or generation: check the image against the applicable Story Bible rules, the shot record and the shot's reference images. Output exactly the JSON from spec section 6 into `tries.supervisor_result`. `unclear` instead of guessing; likeness is a hint only.
- Also for asset view images (design language and wardrobe rules).
- Check that a bound existing image matches the shot size and camera angle.
- Clip check: extract frames at start, middle, end and at each planned cut time (ffmpeg), detect the real cut times, run the same checks, store the result on the clip try. This costs no Buzzy credits.
- Functions to re-run a check and to read results. Status changes: pass → `pruefung` (waits for Juan's approval), fix → `korrigieren`.

## 6. Buzzy connection and production
- Sign-in: OAuth 2.1 authorization code with PKCE against Buzzy's MCP authorization server, following the MCP authorization spec and Buzzy's published metadata (`https://mcp.buzzy.now/.well-known/oauth-protected-resource/mcp`, `https://api.buzzy.now/.well-known/oauth-authorization-server`; dynamic client registration or client ID metadata document as the metadata allows). Routes: connect, callback, disconnect, status. Tokens encrypted at rest, per user, refresh with rotation; on refresh failure the status says "reconnect".
- Generation follows spec D17 variant A: the server calls the Claude API with Buzzy's MCP server attached through Anthropic's MCP connector (https://platform.claude.com/docs/en/agents-and-tools/mcp-connector), `mcp_toolset` with an allowlist (list_model, upload_file, generate_image, generate_video, get_task). Each generation is one server-started request with the exact model, resolution, aspect ratio, duration, prompt and references.
- Jobs: table with kind (image, clip), target (shot, asset view, block), model, prompt, references, status, Buzzy task id, credits, error. A durable runner that survives Vercel function limits (choose by the official Vercel and Supabase docs and say in the pull request what you chose and why). Poll `get_task`, download the result into our storage, create the try, run the supervisor.
- Images: on `fix` regenerate with the supervisor's `promptFix`, maximum 2 automatic retries (3 tries), then status "needs Juan". All tries stay.
- Clips: start only by an explicit user action with the cost estimate shown before. Never retried automatically.
- Credits: read model prices from `list_model`, estimate before a run, record per try and per run, a per-project monthly limit that stops runs, a ledger function for the UI.
- Model list: sync from `list_model` into a table (limits, durations, resolutions, prices) and replace the constants in `lib/models.ts` through a read function.
- Character creation through the platform: from a description and optional reference photos, generate the 5 standard views of a character (and location and prop images) through the same job runner into `asset_views`, with the character sheet prompt from the library.

## 7. Video stage
- Blocks in the database: project, order, shot range, cut plan, references, prompt text, model, quality (draft or final), status, clips as tries. Seed from `data/blocks.json`. Functions to split, merge and reorder blocks, with the duration rules per model (minimum, maximum, allowed values).
- Both ways from spec D7: single shot at model minimum with trim, or combined block with timed cuts.
- Both video prompt forms from spec section 7 (continuous description, timestamped), selectable per block.
- Final cut: assemble the approved clips in film order into one MP4 (ffmpeg: trim to the planned shot lengths, hard cuts), downloadable, plus an edit decision list as CSV.
- Voice: per spoken line a tagged ElevenLabs script from the Voice Cloning prompt (text output; no ElevenLabs call).

## 8. Export
- Planner excerpt for selected shots as text and as PDF, full shot table as CSV and XLSX, package ZIP per project (shots, prompts, rules, approved stills, clips).

## 9. Delivery
- Unit tests and the integration test extended to all of the above (Buzzy and Claude calls behind an interface with a recorded fake for tests).
- In the pull request: what is built, the function contract for the frontend (name, file, parameters, return), environment variables, what you could not verify and why.
- Buzzy's written answer on third-party use of the MCP (spec D17) is still pending; note in the pull request anything in Buzzy's responses that limits this use.

## 10. Password reset mail (small, do this first)
- Claude built the pages: `/[lang]/reset` (request), `/api/auth/confirm` (verifyOtp with `token_hash`, then redirect to `next`), `/[lang]/account` (set a new password with `updateUser`). See `app/[lang]/account/actions.ts`.
- Configure the hosted Supabase project following https://supabase.com/docs/guides/auth/passwords: reset mail template linking to `/api/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/de/account` on the app's URL, Site URL and redirect URLs for production and the Vercel preview domains, and a custom SMTP sender (the built-in service sends 2 mails per hour). Templates in de, en, es if the service allows it. Add the flow to the integration test.

## 11. Buzzy model list: real shape (found 2026-11-29, do this next)
Juan connected Buzzy. "Load models and prices" fails with a ZodError in `syncModels`, because the real `list_model` output differs from `modelSpec`. The real output from Juan's account is saved in `docs/buzzy_list_model_2026-11-29.json`.
- Shape per model: `id, name, resolutions[], aspect_ratios[], modalities[], max_images, max_videos, max_audios, max_text_length, first_last_frame, min_duration, max_duration, durations[], output_modalities[], modes[], provider`. Kind comes from `output_modalities` (`image`, `video`, `audio`). Audio models have empty resolutions.
- **There are no prices in `list_model`.** Quotes can't come from Buzzy this way. Needed: a price table per user (model, resolution, credits per image or per second) that Juan can edit in the Production page, seeded empty; quotes use it and stay blocked for a model without a price. Also record the real credits from `get_task` or the generation result when Buzzy returns them, and show the difference to the quote. One measured value from Juan: "Seedance 2.5 draft", 480p, 10 s, about 350 credits.
- Map the catalog into `model_catalog` with the adapter, keep the raw row, add functions `listPrices`, `setPrice(model, resolution, credits, per)` and expose them in `/api/production`.
