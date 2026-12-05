import { readIdeas } from './inspiration-shared'
import type { FilmCounts, FilmStanding } from './menu'
import type { Hook, HookForm } from './hooks-shared'

/* ───────── The start page above all films ─────────
   Kept free of the database, so the page, the preview and the tests read the same shapes. */

export type StartFilm = { id: string; title: string; active: boolean; archived: boolean; cover: string | null; shots: number; seconds: number; createdAt: string; counts: FilmCounts; standing: FilmStanding }
/** Something that waits for you: images to approve or to fix, a job that needs your decision, new cuts to look at. */
export type Need = { kind: 'review' | 'fix' | 'decide' | 'versions'; projectId: string; project: string; n: number; thumb: string | null; path: string }
/** Something that is working right now: an image or clip being made, or Director's Cut cutting live. */
export type Run = { kind: 'image' | 'clip' | 'other' | 'cut'; projectId: string; project: string; shot: number | null; title: string; since: string; thumb: string | null; path: string }
export type Credits = { used: number; limit: number; films: { id: string; title: string; used: number }[] }
/** A cut approved in the gallery: ready to be posted. */
export type Ready = { id: string; projectId: string; project: string; title: string; seconds: number; format: string; subtitles: string; music: string; thumb: string | null }
export type IdeaPick = { ref: string; title: string; hook: string; source: string; at: string }
export type Learn = {
  inspirations: number
  newest: { id: string; projectId: string; title: string; ideas: number; at: string } | null
  hooks: number
  strongest: Pick<Hook, 'id' | 'line' | 'views' | 'form' | 'thumb'> | null
  topForm: { form: HookForm; count: number; mid: number } | null
  knowledge: number
  notes: { id: string; title: string; category: string }[]
}
export type StartData = { /** When the page was read, so times read like "2 minutes ago". */ now: number; hero: StartFilm | null; films: StartFilm[]; archived: StartFilm[]; needs: Need[]; runs: Run[]; more: number; credits: Credits; ready: Ready[]; learn: Learn; ideas: IdeaPick[] }

/** Job states in which a picture or clip is still being made: the same list the production page treats as active. */
export const RUNNING = ['queued', 'running', 'submitting', 'executing', 'polling', 'checking', 'retry_ready'] as const
/**
 * A job still waits for a decision when it needs one, nobody settled it, and its shot has no approved image yet:
 * an approved image makes an older failed attempt history, whatever its state says.
 */
export function awaitsDecision(j: { kind: string; status: string; settled_at: string | null; shot_id: string | null }, approvedShots: Set<string>) {
  // Only an image attempt is answered by an approved image; a failed voice or clip still has no output of its own.
  return j.status === 'needs_juan' && !j.settled_at && !(j.kind === 'image' && j.shot_id && approvedShots.has(j.shot_id))
}

/** A live cut that has said nothing for this long is taken as left behind, not as running. */
export const CUT_QUIET_MS = 2 * 60 * 60 * 1000

type InspirationRow = { id: string; title: string; status: string; created_at: string; ideas: unknown }

/**
 * The newest ideas from the videos you shared that were not worked out yet.
 * An idea that is worked out becomes a project of the same name, so a project title marks it as taken.
 */
export function pickIdeas(rows: InspirationRow[], projectTitles: string[], max = 3): IdeaPick[] {
  const taken = new Set(projectTitles.map((t) => t.trim().toLowerCase()))
  const out: IdeaPick[] = []
  for (const r of [...rows].sort((a, b) => b.created_at.localeCompare(a.created_at))) {
    if (r.status !== 'ready') continue
    readIdeas(r.ideas).forEach((idea, i) => {
      if (out.length < max && !taken.has(idea.title.trim().toLowerCase())) out.push({ ref: `${r.id}.${i + 1}`, title: idea.title, hook: idea.hook, source: r.title, at: r.created_at })
    })
    if (out.length >= max) break
  }
  return out
}

/** What this month cost, per film and in all, against the limits set per film. Released reservations cost nothing. */
export function creditSummary(entries: { project_id: string; amount: number; status: string }[], projects: { id: string; title: string; monthly_credit_limit: number; archived_at: string | null }[]): Credits {
  const used = new Map<string, number>()
  for (const e of entries) if (e.status !== 'released') used.set(e.project_id, (used.get(e.project_id) ?? 0) + Number(e.amount))
  const films = projects.filter((p) => !p.archived_at || used.has(p.id)).map((p) => ({ id: p.id, title: p.title, used: used.get(p.id) ?? 0 })).sort((a, b) => b.used - a.used)
  return { used: films.reduce((n, f) => n + f.used, 0), limit: projects.filter((p) => !p.archived_at).reduce((n, p) => n + Number(p.monthly_credit_limit), 0), films }
}

/** The things that wait for you in 1 film, in the order you would take them. */
export function needsOf(p: { id: string; title: string; thumb: string | null }, shots: { id: string; stillStatus: string }[], busy: Set<string>, decide: number, versions: number): Need[] {
  const free = shots.filter((s) => !busy.has(s.id))
  const base = { projectId: p.id, project: p.title, thumb: p.thumb }
  const out: Need[] = [
    { ...base, kind: 'review', n: free.filter((s) => s.stillStatus === 'pruefung').length, path: '/film' },
    { ...base, kind: 'fix', n: free.filter((s) => s.stillStatus === 'korrigieren').length, path: '/film' },
    { ...base, kind: 'decide', n: decide, path: '/production' },
    { ...base, kind: 'versions', n: versions, path: '/gallery' },
  ]
  return out.filter((x) => x.n > 0)
}

/** The 1 film the page opens with: the one you had open, otherwise the newest. */
export const heroOf = (films: StartFilm[]) => films.find((f) => f.active) ?? films[0] ?? null

/** Pages the start page may send you to after it opened a film. Anything else is refused. */
export const START_TARGET = /^\/(film|write|video|production|gallery|hooks|knowledge|inspiration(\?show=[0-9a-f-]{36}#i-[0-9a-f-]{36})?|cut\/[0-9a-f-]{36})$/
