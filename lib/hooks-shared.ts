import { z } from 'zod'
import type { Idea } from './inspiration-shared'

/**
 * Hooks: the first sentence of a video and what it brought. Everything here is pure, so the page and the tests share it.
 */
export const HOOK_FORMS = ['question', 'thesis', 'accusation', 'confession', 'invitation', 'number', 'warning', 'irony', 'scene', 'command', 'promise', 'comparison', 'reversal'] as const
export type HookForm = (typeof HOOK_FORMS)[number]
/** Where a first sentence comes from: spoken freely, written as a script, said in a talk, or typed in by hand. */
export const HOOK_ORIGINS = ['voice', 'script', 'talk', 'own'] as const
export type HookOrigin = (typeof HOOK_ORIGINS)[number]
export const HOOK_SORTS = ['views', 'newest', 'reactions'] as const
export type HookSort = (typeof HOOK_SORTS)[number]
/** The knowledge base keeps the rules of the film maker's own voice under this category; the page of the hooks shows them. */
export const VOICE_CATEGORY = 'Sprechregeln'

export type Hook = {
  id: string; line: string; language: string; theme: string; themeAbout: string; audience: string; form: HookForm | ''; origin: HookOrigin
  views: number | null; likes: number | null; comments: number | null; saves: number | null; wordsPerMinute: number | null; seconds: number | null
  url: string; postedOn: string | null; thumb: string; createdAt: string
}

export const hookInput = z.object({
  line: z.string().trim().min(1).max(600),
  theme: z.string().trim().max(80).default(''),
  form: z.enum(['', ...HOOK_FORMS]).default(''),
  language: z.enum(['de', 'en', 'es']).default('de'),
}).strict()

const pick = <T extends string>(v: unknown, all: readonly T[]): T | null => (typeof v === 'string' && (all as readonly string[]).includes(v) ? (v as T) : null)
export type HookFilter = { theme: string | null; origin: HookOrigin | 'borrowed' | null; sort: HookSort }
/** What the address asks for; anything unknown falls back to everything, sorted by views. */
export function readFilter(q: Record<string, string | string[] | undefined>): HookFilter {
  const theme = typeof q.theme === 'string' && q.theme.trim() ? q.theme.trim().slice(0, 80) : null
  return { theme, origin: q.origin === 'borrowed' ? 'borrowed' : pick(q.origin, HOOK_ORIGINS), sort: pick(q.sort, HOOK_SORTS) ?? 'views' }
}
/** The address of the page with 1 filter changed, the others kept. */
export function filterHref(base: string, f: HookFilter, change: Partial<HookFilter>) {
  const n = { ...f, ...change }, q = new URLSearchParams()
  if (n.theme) q.set('theme', n.theme)
  if (n.origin) q.set('origin', n.origin)
  if (n.sort !== 'views') q.set('sort', n.sort)
  const s = q.toString()
  return `${base}${s ? `?${s}` : ''}#list`
}

export const median = (a: number[]) => { if (a.length === 0) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) }
const reactions = (h: Hook) => (h.likes ?? 0) + (h.comments ?? 0) + (h.saves ?? 0)
const ORDER: Record<HookSort, (a: Hook, b: Hook) => number> = {
  views: (a, b) => (b.views ?? -1) - (a.views ?? -1),
  newest: (a, b) => (b.postedOn ?? b.createdAt).localeCompare(a.postedOn ?? a.createdAt),
  reactions: (a, b) => reactions(b) - reactions(a),
}
export type HookGroup = { theme: string; about: string; audience: string; mid: number; hooks: Hook[] }
/** The hooks by theme, the theme that reaches furthest first. A hook without a theme goes last. */
export function groupHooks(hooks: Hook[], f: HookFilter): HookGroup[] {
  const shown = hooks.filter((h) => (!f.theme || h.theme === f.theme) && (!f.origin || f.origin === 'borrowed' || h.origin === f.origin))
  const by = new Map<string, Hook[]>()
  for (const h of shown) by.set(h.theme, [...(by.get(h.theme) ?? []), h])
  return [...by.entries()].map(([theme, list]) => {
    const told = list.find((h) => h.themeAbout || h.audience)
    return { theme, about: told?.themeAbout ?? '', audience: told?.audience ?? '', mid: median(list.flatMap((h) => (h.views === null ? [] : [h.views]))), hooks: [...list].sort(ORDER[f.sort]) }
  }).sort((a, b) => (a.theme === '' ? 1 : b.theme === '' ? -1 : b.mid - a.mid || a.theme.localeCompare(b.theme)))
}
/** How far each form of a first sentence reaches: the middle of the views, for every form with at least 3 videos. */
export function formReach(hooks: Hook[]): { form: HookForm; count: number; mid: number }[] {
  const by = new Map<HookForm, number[]>()
  for (const h of hooks) if (h.form && h.views !== null) by.set(h.form, [...(by.get(h.form) ?? []), h.views])
  return [...by.entries()].filter(([, v]) => v.length >= 3).map(([form, v]) => ({ form, count: v.length, mid: median(v) })).sort((a, b) => b.mid - a.mid)
}
export const themesOf = (hooks: Hook[]) => [...new Set(hooks.map((h) => h.theme).filter(Boolean))].sort((a, b) => a.localeCompare(b))

export type Trait = { name: string; value: string; note: string; avoid: boolean }
/**
 * The rules of the film maker's own voice as the knowledge base holds them: 1 rule per line, "name | value | note".
 * A line that begins with "!" is something to avoid. Lines without a bar are the introduction.
 */
export function readVoice(body: string): { intro: string; traits: Trait[] } {
  const intro: string[] = [], traits: Trait[] = []
  for (const raw of body.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const avoid = line.startsWith('!'), parts = (avoid ? line.slice(1) : line).split('|').map((p) => p.trim())
    if (parts.length >= 2 && parts[0]) traits.push({ name: parts[0], value: parts[1] ?? '', note: parts.slice(2).join(' | '), avoid })
    else if (!line.includes('|')) intro.push(line)
  }
  return { intro: intro.join(' '), traits: traits.slice(0, 12) }
}

/** A hook as the idea the writing steps start from: the first sentence is fixed, everything after it is still to be written. */
export function hookIdea(h: Pick<Hook, 'line' | 'theme' | 'themeAbout' | 'audience' | 'form' | 'language'>): Idea {
  const facts = [
    h.theme && `Theme: ${h.theme}${h.themeAbout ? ` (${h.themeAbout})` : ''}.`,
    h.audience && `It speaks to: ${h.audience}.`,
    h.form && `The opening is a ${h.form}.`,
  ].filter(Boolean).join(' ')
  return {
    // The title names the project the hook is developed in, so it is the sentence itself and not its theme, which many hooks share.
    mind: '', title: h.line.slice(0, 120), hook: h.line.slice(0, 600),
    concept: `A short video that opens with exactly this first sentence, spoken by the film maker in his own voice: "${h.line}" ${facts} The sentence stays as it is, in its language (${h.language}). Everything after it is still open: what the video proves, how it turns, and how it ends.`,
    figures: [], resolution: '', world: '', from: [], firstShots: [],
  }
}
