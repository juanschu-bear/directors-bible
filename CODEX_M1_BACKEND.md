# Director's Bible: Codex job M1 (backend)

Repo: this repository (Next.js 16 App Router, TypeScript). Read `AGENTS.md` first: this Next.js version has breaking changes, the docs are in `node_modules/next/dist/docs/`.
Product spec: `docs/Directors_Bible_Spec_v0.5.md`. Claude builds design and frontend. This job is backend.

## What exists
- `app/[lang]` with German, English, Spanish (dictionaries in `app/[lang]/dictionaries/*.json`), `proxy.ts` for the locale redirect, theme switch at `app/theme/route.ts`.
- Board page `app/[lang]/page.tsx` reading seed data from `data/shots.json` through `lib/shots.ts` (31 shots of "The Long Table").

## Build
1. **Supabase project** "directors-bible" (new project, Juan's account). Put every SQL migration in `supabase/migrations/` with a clear name. Tell Juan which project each SQL runs in.
2. **Login** following the official Supabase guide for Next.js server-side auth (https://supabase.com/docs/guides/auth/server-side/nextjs): `@supabase/supabase-js` and `@supabase/ssr`, `lib/supabase/client.ts`, `lib/supabase/server.ts`, session refresh inside the existing `proxy.ts` (keep the locale redirect working), page protection with `supabase.auth.getClaims()`. One account (Juan), e-mail plus password, sign-up closed. Login page route: `app/[lang]/login`. Claude styles it, deliver it working and unstyled.
3. **Data model** with a `user_id` on every table and row level security so a user sees only own rows:
   - `projects` (title, target length, language, aspect ratio)
   - `shots` (all fields of `data/shots.json`, plus project id, still status, clip status, notes, image model, video model)
   - `bible_rules` (category, name, severity blocker or warning, prompt text, check text, applies to, status)
   - `assets` (kind: location, character, prop; name; description; prompt) and `asset_views` (asset id, view: front, side, back, full body, face close-up, or free label; image)
   - `tries` (shot id or asset id, kind still or clip, prompt used, image or clip file, source: manual or buzzy, supervisor result JSON, credits used, Juan's decision, created at)
4. **Storage**: private bucket for images and clips, signed URLs for display.
5. **Manual image drop**: server action or route that accepts an image for a shot or asset view (upload, paste, drop), stores it, creates a `tries` row and sets the still status to "pruefung".
6. **Import**: script that loads `data/shots.json` into `shots` for the project "The Long Table", and the 12 seed rules from spec section 4 into `bible_rules`.
7. **Read and write functions** in `lib/` for the frontend: list shots with their latest try and signed thumbnail URL, get one shot with all tries, update status and notes, list and edit rules, list assets with views. Replace the JSON import in `lib/shots.ts` with the database read and keep the exported types.
8. **Export**: route that returns the shot planner excerpt for selected shot numbers as plain text (format as in spec D13: shot, size, angle, camera movement, duration, image and action, narrative purpose, reference images, dialogue) and the full shot table as CSV.
9. Environment variables in `.env.example`, and set them in Vercel (Juan's personal account) for the deployment.

## Done when
- `npm run build` passes, login works, the Board shows the 31 shots from the database, an image dropped on a shot appears as a try with status "Zur Prüfung", and the excerpt export for shots 1 to 4 returns the text.
