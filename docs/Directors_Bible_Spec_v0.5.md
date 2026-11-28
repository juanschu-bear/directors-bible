# Director's Bible: Product Spec

**Name:** Director's Bible (decided by Juan, 2026-11-28). In this doc: "the platform".
**Version:** Draft v0.5 (2026-11-28). Replaces v0.1 to v0.4.
**Status:** Nothing marked OPEN or PROPOSAL is decided until Juan marks it APPROVED.
**Language of this doc:** English (technical doc). Chat summary is German.

**What changed since v0.4 (important):**
1. **Correction.** v0.4 wrongly recorded that the platform does not generate anything and has no Buzzy connection. That was never Juan's intent. The platform exists to automate the workflow: it generates images and clips through Buzzy, the supervisor checks every result, regenerates when a check fails (1 to 2 tries), and sorts everything automatically.
2. Part B decisions updated by Juan (D1, D5, D6, D7, D10, D13, D14), new open items D15 to D17.
3. New in the pipeline: image production with automatic retry (stage 9) and video production with a model-aware duration plan (stage 10).
4. New from the course leader's prompt library: Seedance master prompts, the 3-panel character sheet, the voice cloning prompt. The planner excerpt export is approved.
5. Test of the leader's method in Buzzy (2026-11-28, shots 1 to 4) is running. Its result can change the video prompt form (section 7).

**What changed since v0.3:** D2 (Next.js with TypeScript), D3 (Supabase plus Vercel), D4 (Claude model for writing and image check), D8 (hard cut for shot 21) and D12 (5 character views) are DECIDED.

---

## 1. One-line pitch

A continuity supervisor and production line for AI films.

**Problem:** AI generates every shot alone, so details drift between shots (a different chair, a different floor, a different face), and every fix costs hand work and credits.
**Solution:** The platform holds the Story Bible, which is the list of fixed rules of your film. It builds the prompts from those rules, generates through Buzzy, checks every result against the rules and regenerates failed images automatically (1 to 2 tries).
**Gain:** Problems are caught at the cheap still-image stage, before any credits go into video, and you spend your time approving, not fixing.

---

## 2. Scope

**v1 user:** Juan only, one active project at a time. Login and user management come later (D5).

**In v1:**
1. Develop idea, story, script, world and shot plan with Claude's help.
2. Keep the Story Bible and build every prompt from it.
3. Generate images through Buzzy with the model Juan picks, check each result against the Story Bible, retry automatically up to 2 times, sort results into the right shot and asset (needs the Buzzy connection, see D17).
4. Plan and write video prompts per shot and per generation, adapted to the chosen video model, and generate clips through Buzzy. A clip is generated only when Juan starts it himself, with the cost shown first. Clips are never generated or regenerated automatically.
5. Export in a form that is easy to use in Buzzy, including the shot planner excerpt for selected shots (text and PDF).
6. Manual path stays: Juan can drop in an image he made himself in Buzzy at any time.

**Not in v1:** Checking video clips (D10), voice cloning script (D14), merging or editing clips, public sign-up, billing, team features.

---

## 3. Part A: Pipeline

The pipeline follows the exact steps Juan and Claude went through on "The Long Table". Every writing stage starts from a prompt of Juan's course (the library holds them in the original wording), filled with the approved output of the stages before.

| # | Stage | Library prompt | Output | Feeds the Story Bible | Juan's gate |
|---|-------|----------------|--------|-----------------------|-------------|
| 0 | Project | none | Title, target length, language, aspect ratio | no | none |
| 1 | Idea and directions | P1 Creative Director | Core concept, 5 story directions, a recommendation | no | Pick 1 |
| 2 | Treatment | P2 | Cinematic treatment | no | Approve |
| 3 | Script | P3 | Script with voiceover. Needed adjustments are listed first and never applied silently | Tone, setting, characters | Approve |
| 4 | Environments | P4 | Shared design language, environment list with prompts, final list, generation priority | Yes: materials, furniture, architecture, light | Approve each environment |
| 5 | Characters and assets | P5 | Shared wardrobe and style, characters, props, prompts, final lists, generation priority | Yes: wardrobe, consistency notes | Approve each, faces by Juan |
| 6 | Character sheets | new (section 4) | Multi-view sheet prompt per character | Yes: likeness | Approve |
| 7 | Gap analysis | P6 | Covered, missing, variations, what to create next | no | Approve |
| 8 | Shot plan | P7 | Shot table with image prompt per shot | no | Approve |
| 9 | Image production | Supervisor | Generated images per shot and asset: Buzzy generation, supervisor verdict, up to 2 automatic retries, automatic sorting | Reads the Bible | See D15 |
| 10 | Video production | video prompts (section 7) | Duration plan, video prompts, clips per generation | no | Approve plan, review clips |
| 11 | Export | none | Package: shot table, prompts, approved images, planner excerpt for selected shots (text and PDF) | no | none |

**Where Buzzy comes in (stages 9 and 10):** The platform sends the prompt and the right reference images to Buzzy, waits for the result, stores it, runs the supervisor and either accepts it into the shot, retries with the supervisor's fix, or stops and marks it "Needs Juan". The supervisor checks from stage 4 onward, so a wrong chair or floor is caught on the environment image and never reaches the shot stills.

**Carried-over rules:**
- A shot can be bound to an existing image with no generation (example: Shot 1 used `Pic_1_new`). Lesson from the test on 2026-11-28: the agent found that `Pic_1_new` shows the terrace and table, not the extreme wide view from the sea that Shot 1 asks for. So a bound image is also checked against the shot size and camera angle, and the platform warns when they differ.
- Every stage can be re-opened. Re-opening stage N marks later stages that depend on it as "outdated" and never deletes them.
- Video prompt form: see section 7 (Juan's standing rule and the leader's method differ, test running).

---

## 4. Story Bible

The Story Bible is the core of the platform. It is a list of rules. Each rule has a **prompt text** (inserted into shot prompts where it applies) and a **check text** (used by the supervisor).

**Rule fields:** id, category, prompt text, check text, severity (`blocker` or `warning`), applies to (all shots, or specific locations or characters).

**Seed content for "The Long Table"** (from the prompts we already wrote and approved):

| Category | Rule |
|----------|------|
| Terrace | Pale limestone terrace on a cliff above the sea. It is not at water level |
| Pier | Separate modern teak pier below, with limestone steps and an olive tree |
| Table | Pale oak long table with a heavy block base |
| Chairs | Woven armchairs: pale oak frame, woven cord back, grey linen cushion |
| Lanterns | Brass, hand-sized |
| Place settings | Sand-colored ceramic |
| Architecture | Timber pavilions with large glass walls, terraced cliffside resort |
| Sea | Calm |
| People | Groomed, high-quality clothing, luxury resort look. Nothing rustic or disheveled |
| Likeness | Juan (Man, the builder) must match the approved character views |
| Count | No extra people beyond the shot's "People in frame" value |
| Format | Photorealistic cinematic still, 16:9 |

Changing a rule marks affected stills as "needs recheck".

**How the Bible fills itself:** The shared design language (stage 4) and the shared wardrobe and style (stage 5) become Story Bible rules automatically. The platform proposes each rule with prompt text and check text, and Juan approves, edits or deletes it. Nothing enters the Bible without his OK.

**Character sheets (stage 6):**
- Decided (D12): 5 views per character: front, side, back, full body, face close-up.
- Per shot, the platform proposes which views to attach, based on shot size (face views for close-ups, full body views for wide shots) and respecting the model's reference limit.
- The course leader's sheet is a different format: 1 image with 3 panels in 21:9 (front body from neck to shoes, rear full body, 3/4 head-and-shoulders portrait). It stays in the library as an alternative template. On 2026-11-28 we noted that a 3-panel image made a model draw duplicate figures in one test (shot 8), so the 5 single views stay the default until a test shows otherwise.

---

## 5. Shot table

These fields mirror the table from Juan's course sheet and the Shot Studio page we already built.

| Field | Notes |
|-------|-------|
| Order | Generation order (below) |
| Shot # | Film order |
| Status | To do, Generating, Needs fix, Needs Juan, Approved |
| Shot description, Subject / Action, Shot size, Camera angle, Camera movement | |
| Estimated duration (s) | Start and End are computed from film order |
| Narrative purpose | |
| Image generation prompt | Built from shot text plus Story Bible prompt texts. Juan can override |
| Attach (references) | List of asset ids. The platform proposes the character views that fit the shot size and respects the model's reference limit |
| Voiceover | Optional |
| Act, Phase, People in frame | Drive the generation order |
| Image source | Generated through Buzzy, dropped in by hand, or existing image |
| Tries | Every try with prompt, image, supervisor result, credits used and Juan's decision |
| Video prompt and clip | From stage 10 |

**Generation order:** Phase 1 is the Act 1 test (shots 1 to 8). Phase 2 is golden hour and sunset. Phase 3 is night. Phase 4 is lanterns and finale. Inside a phase the order goes from no people, to 1 person, to groups. Empty-environment shots are easy to verify and lock the world before faces appear.

**Current film:** 31 shots, 90.5 seconds.

**Model limits shown in the shot editor** (so prompts never get rejected in Buzzy): maximum prompt length, maximum number of references, resolutions, and for video the allowed durations of the model Juan picks.

---

## 6. Supervisor

**Input:** The generated still, the shot record, the Story Bible rules that apply, the shot's reference images.

**Applies from stage 4:** The supervisor checks environment and character images against the design language and wardrobe rules too, not only shot stills.

**Output (JSON):**
```json
{
  "verdict": "pass | fix",
  "checks": [
    { "ruleId": "chairs", "result": "pass | fail | unclear", "note": "short reason" }
  ],
  "promptFix": "one sentence to add to the prompt for the next try"
}
```

**Checks:** Chairs, table, floor, terrace vs. pier geography, wardrobe, people count, composition vs. shot size and angle, artifacts (hands, faces, text), likeness against the character views.

**Honesty rules:**
- The supervisor says `unclear` instead of guessing. Unclear counts as not passed for `blocker` rules.
- Likeness is the weakest check. It is a hint for Juan, never a verdict.

**Retry policy (Juan, 2026-11-28: "ein-, zweimal, bis es passt"):**
- On `fix`, the platform regenerates with the supervisor's `promptFix` added. Maximum 2 automatic retries per image, so 3 tries in total.
- All tries are kept and shown side by side. Nothing is overwritten.
- After the last try the platform stops, keeps the best try, and marks the shot "Needs Juan" with the supervisor's reasons.
- Automatic retries apply to images only. A clip is never regenerated automatically (Juan, 2026-11-28), because a clip costs far more than an image.
- Every retry costs credits. See D16.

---

## 7. Prompt library

The library holds the course prompts in Juan's original wording (`Directors_Bible_Prompt_Library_v0.1.md`, to be extended).

- Juan can add, edit and version prompts. Each prompt has a stage, a name and its placeholders.
- A prompt never runs with an empty placeholder. The platform blocks it and says which one is missing.

**New from the course leader's document "Prompt Templates" (shared 2026-11-28), to be added to the library:**
- **Director Master Prompt (short Seedance prompt).** Used for the test on 2026-11-28.
- **MASTER PROMPT v2 (long Seedance prompt).** Adds a source hierarchy, reference roles, wardrobe and character locks, a validation step before generating (PASS, CAUTION, BLOCKED), no automatic retries and no extra images.
- **Character Sheet (3 panels, 21:9).** See section 4.
- **Voice Cloning (audio to a tagged ElevenLabs script).** For later (D14).

**Video prompt form (open, decided after the test):**
- Juan's standing rule: one continuous description per clip, no shot lists, no timestamps, no section titles, no transcript.
- The leader's master prompt asks the agent to write one timestamped prompt when several shots are combined in one generation.
- Test result so far (2026-11-28, shots 1 to 4): the Buzzy agent chose one 10 second generation with 4 timed cuts (0 to 3, 3 to 4.5, 4.5 to 7, 7 to 10 s) and wrote a timestamped prompt. The clip result is pending.
- Until the clip is reviewed, the platform supports both forms and Juan picks per generation.

---

## 8. Screens

1. **Board:** The Shot Studio we already have: timeline, filters, generation order or film order, "Next up", copy prompt, status control, notes, paste or drop images, lightbox.
2. **Story Bible:** Rule list and editor.
3. **World:** Asset cards for locations, characters, objects, with their views.
4. **Check:** Tries per shot side by side, supervisor result, proposed prompt fix.
5. **Production:** Runs for images and clips: what is queued, running, done, failed, credits used.
6. **Video:** Model choice, duration plan per generation, video prompt, clip.
7. **Export:** Package, planner excerpt for selected shots as text and PDF.
8. **Prompt library.**
9. **Guide:** A short explanation inside the interface of what each screen does and what comes next.

**UI rules from Juan:** Light and dark versions. Responsive, usable on a phone. Layout works without JavaScript. English, German and Spanish with a switch (texts that users type themselves are not translated). Claude builds design and frontend with the design skills Juan activated. No generic AI look. HTML mockup first, approval, then code.

---

## 9. Part B: Decisions

"Proposal" is Claude's suggestion only. Juan's words are quoted where he decided.

**D1. How do images get into the platform? CHANGED by Juan, 2026-11-28: automatic through Buzzy.**
- The platform sends prompts and references to Buzzy through the Buzzy MCP, receives the images and sorts them into the right shot and asset.
- Manual drop stays as a second path.
- Condition: depends on D17 (can our own app use the connection). If it cannot, we come back to Juan before changing the plan.

**D2. Stack. DECIDED by Juan, 2026-11-28: Next.js with TypeScript.**
- Reason: One language for UI and backend. The official Anthropic TypeScript SDK exists. The app is I/O bound (Claude calls, Buzzy calls, uploads, database).

**D3. Storage and hosting. DECIDED by Juan, 2026-11-28: Supabase plus Vercel.**
- Juan has no Vercel team, so this runs on his personal account.

**D4. Which model writes and which model checks images? DECIDED by Juan, 2026-11-28: A Claude model through the API for both.**
- Exact model per task is chosen at build time and shown to Juan.

**D5. Users. DECIDED by Juan, 2026-11-28: Juan only for now.**
- Login and users can be built later. The data model carries a user id from the start so this stays easy.

**D6. Image model. DECIDED by Juan, 2026-11-28: selectable per shot, Seedream 5.5 as default.**
- The platform shows the limits per model (see Part C): maximum references and prompt length. "Limits" also means credits per image (5 to 15).
- The platform picks and trims references to the model's limit.

**D7. Clips shorter than 4 seconds. DECIDED by Juan, 2026-11-28: the platform adapts to the chosen video model.**
- Fact: 25 of our 31 shots are shorter than 4 seconds. Seedance 2.5, magi-2 and Veo 3.1 have a 4 second minimum. Lower minimums: wan3.0-video 2 seconds, Kling 4.0 3 seconds.
- Juan picks the video model. The platform reads its allowed durations and builds the duration plan for it.
- Both ways are in the spec:
  - **Way A:** Generate a single shot at the model minimum and trim in the edit.
  - **Way B:** Combine consecutive shots in the same place into one generation with timed cuts (the leader's method). Needs a check in the clip that the cuts land where planned.
- Juan wants to use a newer video model more. Name to be confirmed by Juan.

**D8. Film question: Shot 21 geography. DECIDED by Juan, 2026-11-28: Hard cut from terrace to pier.**

**D9. More prompts.** The course prompts are in the library and the leader's new ones are listed in section 7. Juan sends more at any time (open by nature).

**D10. Check video clips too. Later, not in v1.**
- The platform would take frames from a clip (start, middle, end) and run the same checks as for stills.
- The leader's document has no check of finished clips, only a validation before generating.
- A clip check costs no Buzzy credits (a few frames go to the Claude model). It never starts a generation. Clarified by Juan's question, 2026-11-28. Juan decides whether the check moves into v1 (the test on 2026-11-28 showed what it would catch: wrong scene in shot 3, cut times off by up to 0.8 s, lit lanterns).

**D11. Platform name.** Decided: Director's Bible.

**D12. Character sheet views. DECIDED by Juan, 2026-11-28: 5 views.**

**D13. Planner excerpt export. APPROVED by Juan, 2026-11-28 (go).**
- For selected shots the platform creates the shot planner excerpt as copyable text and as PDF.
- Text is the main path because Buzzy accepts only text and images in the prompt box, not PDF.

**D14. Voice cloning script. APPROVED as "later" by Juan, 2026-11-28 (go).**
- Not in v1. Comes when the spoken lines are due.

**D18. Build decisions. APPROVED by Juan, 2026-11-28.**
- Languages: Next.js built-in way from the official guide (`app/[lang]`, one JSON dictionary per language, `proxy.ts` for the redirect), no extra library.
- Login: Supabase Auth following the official Next.js server-side guide (`@supabase/ssr`, `getClaims()`), 1 account.
- Buzzy connection: Variant A (Claude inside the platform calls Buzzy through the MCP connector), built in M4.
- Build order: M1 frontend by Claude and M1 backend by Codex in parallel, then M2, M3, M4.
- Theme: follows the system setting, a plain link sets a cookie to override (works without JavaScript).

**D15. Who approves images after the supervisor? OPEN.**
- Earlier rule: Juan approves every still. New rule: the supervisor regenerates automatically.
- Proposal: An image the supervisor passed goes to Juan's approval queue anyway, where he can approve many at once. An image the supervisor could not pass after 3 tries goes to "Needs Juan". Nothing is final without Juan's tap.

**D16. Credit control. OPEN.**
- Fact: Juan has 16,000 credits per month. Images cost 5 to 15 credits, clips much more. Automatic retries multiply the cost.
- Proposal: Show an estimate before a run starts, show credits used per try and per run, and stop a run when it passes a limit Juan sets.
- Decided by Juan, 2026-11-28: Clips start only on his tap, with the cost shown first, and are never retried automatically.

**D17. Can our own app use the Buzzy connection? OPEN, must be checked in official sources before any build.**
- Facts from Buzzy's own page (https://www.buzzy.now/mcp): Server URL `https://mcp.buzzy.now/mcp`. You add it as a custom connector and sign in with your Buzzy account. Listed clients: Claude, ChatGPT, Cursor, Claude Code, OpenClaw, Hermes ("supported in this demo").
- Verified 2026-11-28 from Buzzy's own published metadata (`https://mcp.buzzy.now/.well-known/oauth-protected-resource/mcp` and `https://api.buzzy.now/.well-known/oauth-authorization-server`): The MCP server uses OAuth with a Bearer token in the Authorization header, scope `mcp`, authorization server `https://api.buzzy.now`. Authorization endpoint `https://www.buzzy.now/mcp-oauth`, token endpoint `https://api.buzzy.now/oauth/token`, dynamic client registration at `https://api.buzzy.now/oauth/register`, client ID metadata documents supported. Grant types: authorization code (PKCE with S256) and refresh token. Token endpoint auth method: none (no client secret). Scopes offered: mcp, openid, email.
- What this means: Per-user sign-in by Juan once in the browser, then our server holds his access token and refreshes it. This fits the platform design in principle.
- Still not verified (needs Buzzy's written answer): whether third-party apps are approved for production use, when refresh tokens are issued and how long they last, rate limits, concurrency and polling rules for `get_task`, credit attribution for MCP generations, and whether the three tools we need (generate_image, generate_video, get_task) are available on every account. A refresh failure must lead to a "reconnect Buzzy" prompt for Juan, never to a silent stop. Tokens are stored encrypted on the server.
- From the Terms as read in an earlier chat on 2026-11-28: automated access by bot or script is forbidden (section 3), MCP is not mentioned. Commercial use is unclear (sections 2 and 9). Buzzy offers the MCP itself, so use through clients is likely fine, but use from our own app is not confirmed.
- Next step: Claude reads the official Buzzy documentation and Anthropic's official MCP documentation, then explains the options to Juan with a recommendation. No own workaround. In parallel Juan can add this question to his support message to Buzzy: "May we call the Buzzy MCP from our own server-side application, how does authentication work for that, and what limits apply?"
- The way the connection is built is an architecture decision. It is not decided here and needs Juan's approval. Two variants:
  - **Variant A (proposal after Juan's idea, 2026-11-28):** The platform server calls the Claude API with Buzzy's MCP server attached (Anthropic's MCP connector, https://platform.claude.com/docs/en/agents-and-tools/mcp-connector). Claude, a client Buzzy lists as supported, calls the Buzzy tools. This is the same thing Juan does today in the chat, only in the platform's own interface. Our app still owns the OAuth sign-in and token refresh (the connector does not), controls the loop (each try, the 2 retry limit, credit counting) because every generation is started by our own request, and limits Claude to an allowlist of tools (generate_image, generate_video, get_task, list_model, upload_file). The connector is in beta and Claude chooses the tool call, so prompts must name the exact model and parameters.
  - **Variant B:** Our backend is the MCP client and calls the Buzzy tools directly, with Claude only writing and checking. Full control of every call, but Buzzy does not list own apps as supported clients, so it needs Buzzy's approval for sure. Needs a reading of the official MCP client documentation before a decision.
  - Both variants need the same Buzzy OAuth token and the same written answer from Buzzy.

---

## 10. Part C: Buzzy facts the platform uses

Checked on 2026-11-28 from Buzzy's model list and Buzzy's own pages.

**Image models:**

| Model | Max references | Resolution | Max prompt length |
|-------|----------------|-----------|-------------------|
| Seedream 5.5 | 14 | 1k, 2k | 5,000 |
| Nano Banana 2.1 | 14 | 1k, 2k, 4k | 32,768 |
| gpt-image-2 variants | 16 | 1k, 2k, 4k | 32,000 |
| mj_v8.2 | 5 | 1k | 4,000 |

**Video models:**

| Model | Resolution | Duration | Max images | First/last frame | Max prompt length |
|-------|-----------|----------|-----------|------------------|-------------------|
| Seedance 2.5 | up to 1080p | 4 to 30 s | 30 | yes | 10,000 |
| magi-2 | 1080p | 4 to 30 s | 10 | yes | 20,000 |
| Kling 4.0 | up to 1080p | 3 to 30 s | 10 | yes | 10,000 |
| Veo 3.1 | up to 4k | 4, 6 or 8 s | 3 | yes | 2,000 |
| wan3.0-video | up to 1080p | 2 to 30 s | 10 | yes | 20,000 |

**Buzzy Video Agent (Agent Mode in the Buzzy interface):** Takes a prompt, reference images and a model, builds a storyboard table and a video plan, then generates. The leader's master prompts are written for it. Test on 2026-11-28 with the short master prompt: the agent built a storyboard table with exact start, end and duration per shot, planned one multi-shot generation of 10 seconds in 16:9 with Seedance 2.5 Draft at 480p, used the confirmed `Pic_1_new` as opening frame and flagged that it did not match the planned wide view.

**Buzzy MCP tools seen in the Buzzy connector (names only):** list_model, generate_image, generate_video, generate_audio, get_task, upload_file, create_project, create_story, create_storyboard, generate_story_assets, generate_story_clips, merge_videos, load_workflow (skill catalog), export_file. Whether the Video Agent itself can be started through these tools is not confirmed (part of D17).

**Prompt box limits seen in the test:** Buzzy's prompt box accepts text and images only, not PDF.

---

## 11. Size and build order (needs approval)

Claude builds design and frontend. Codex gets backend items only.

| Milestone | Claude | Codex |
|-----------|--------|-------|
| M1 Data and Board | HTML mockups, then Board, Story Bible and World screens | Data model with user id, storage, manual image drop, import of the existing 31 shots, export |
| M2 Check | Check screen | Supervisor service (Story Bible checks on images) |
| M3 Writing stages | Screens for stages 1 to 8, prompt library | Prompt chain and storage for stages 1 to 8 |
| M4 Buzzy production | Production and Video screens | Buzzy connection (after D17), jobs and polling, retry loop, credit tracking, automatic sorting |
| M5 Export | Export screen | Export formats, planner excerpt as text and PDF |

**Size:** Medium to large. 9 screens, 1 database, 3 kinds of AI calls (writing, image check, Buzzy generation), a job queue with polling and a retry loop, credit tracking. The effort sits in the quality of the Story Bible and supervisor prompts, which must be tuned with real images, and in the Buzzy connection.

M1 to M3 start as soon as Juan approves the M1 mockups and the build plan (i18n approach, login, build order). D17 only gates M4 (Buzzy production), not M1 to M3.

---

## 12. Next steps

1. Juan answers D15 and D16 (or says "proposal is fine").
2. Claude reads the official Buzzy and Anthropic MCP documentation and explains the connection options (D17). Juan adds the question to his Buzzy support message.
3. Juan sends the clip from the test (shots 1 to 4). It decides the video prompt form (section 7) and shows how way B (D7) works.
4. Claude updates the mockups: Production screen, Video screen, Export with the planner excerpt.
5. Codex jobs are written only after mockups and decisions are approved.
