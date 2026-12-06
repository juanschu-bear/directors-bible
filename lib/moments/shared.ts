import { z } from 'zod'

/**
 * Moments: the places in a piece of material worth cutting a clip around.
 * Kept free of server code so the page, the reading run and the tests share 1 definition.
 */
export const MOMENT_KINDS = ['hook', 'punch', 'number', 'contrast', 'question', 'story', 'peak', 'visual'] as const
export type MomentKind = (typeof MOMENT_KINDS)[number]
export type Moment = { id: string; from: number; to: number; kind: MomentKind; title: string; line: string; strength: 1 | 2 | 3; why: string; /** The headline put on screen above a clip made from this moment, in the language spoken in the material. */ board?: string }
export type Word = { w: string; t: number; e: number }
export type Measures = { duration: number; width: number; height: number; hasAudio: boolean; cuts: number[]; motion: number[]; loudness: number[]; silences: { from: number; to: number }[]; beats: number[]; tempo: number | null }
export type ReadingStatus = 'queued' | 'reading' | 'ready' | 'failed'
export type Reading = { status: ReadingStatus; error: string | null; summary: string; language: string; words: Word[]; measures: Measures | null; moments: Moment[]; updatedAt: string }

/** A clip shorter than this is no clip; longer than this it is no moment any more but a chapter. */
export const MOMENT_MIN_S = 2
export const MOMENT_MAX_S = 75
/** A sentence that opens a clip has to land fast. */
export const HOOK_MAX_S = 12
export const MAX_MOMENTS = 24

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/** Words joined into phrases wherever the speaker pauses, for the speech lane of the timeline. */
export function phrases(words: Word[], gap = 0.45) {
  const out: { from: number; to: number; text: string }[] = []
  for (const w of words) {
    const last = out.at(-1)
    if (last && w.t - last.to <= gap) { last.to = w.e; last.text += ' ' + w.w } else out.push({ from: w.t, to: w.e, text: w.w })
  }
  return out
}

/** The transcript as lines with their time, as the model reads it: a new line at every pause, every end of a sentence and after 14 words, so every moment can be placed to the second. */
export function transcriptText(words: Word[]) {
  const lines: { from: number; to: number; words: string[] }[] = []
  for (const w of words) {
    const last = lines.at(-1)
    const prev = last?.words.at(-1) ?? ''
    if (last && w.t - last.to <= 0.6 && !/[.?!…]$/.test(prev) && last.words.length < 14) { last.to = w.e; last.words.push(w.w) } else lines.push({ from: w.t, to: w.e, words: [w.w] })
  }
  return lines.map((l) => `[${l.from.toFixed(1)}-${l.to.toFixed(1)}] ${l.words.join(' ')}`).join('\n')
}

/**
 * Moves the edges of a moment onto the edges of words, so a clip never starts or ends in the middle of a word.
 * The start goes to the beginning of the first word that is not over yet, the end to the end of the last word that has begun.
 */
export function snap(from: number, to: number, words: Word[], duration: number) {
  let a = Math.max(0, Math.min(from, duration)), b = Math.max(0, Math.min(to, duration))
  if (words.length > 0) {
    const first = words.find((w) => w.e > a + 0.05)
    const inside = words.filter((w) => w.t < b - 0.05)
    const last = inside.at(-1)
    if (first && first.t < b) a = first.t
    if (last && last.e > a) b = last.e
  }
  return { from: Math.round(a * 100) / 100, to: Math.round(b * 100) / 100 }
}

// Text that runs too long is cut to size; it never throws away the whole answer.
const cut = (n: number) => z.string().default('').transform((x) => x.trim().slice(0, n))
const answer = z.object({
  summary: cut(600),
  language: cut(12),
  moments: z.array(z.object({
    from: z.number().finite(), to: z.number().finite(),
    kind: z.enum(MOMENT_KINDS),
    title: z.string().trim().min(1).transform((x) => x.slice(0, 90)),
    line: z.string().default(''),
    strength: z.number().int().min(1).max(3),
    why: cut(240),
    board: cut(60),
  })).transform((a) => a.slice(0, 60)),
})

/** The spoken words of a stretch, taken from the transcript itself: exact, and short enough to show. */
export function spokenLine(words: Word[], from: number, to: number, max = 400) {
  const text = words.filter((w) => w.t >= from - 0.05 && w.e <= to + 0.05).map((w) => w.w).join(' ').replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  const head = text.slice(0, max - 1)
  return `${head.slice(0, Math.max(head.lastIndexOf(' '), max / 2))}…`
}

/** The model's answer as moments: read from the first JSON object in the text, put onto word edges, too short or too long ones dropped, overlapping twins of the same kind merged away, strongest first in time order. */
export function readMoments(text: string, words: Word[], duration: number, id: () => string = () => crypto.randomUUID()): { summary: string; language: string; moments: Moment[] } {
  const start = text.indexOf('{'), end = text.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('moments_unreadable')
  const parsed = answer.safeParse(JSON.parse(text.slice(start, end + 1)))
  if (!parsed.success) throw new Error('moments_unreadable')
  const kept: Moment[] = []
  for (const m of parsed.data.moments) {
    const { from, to } = snap(Math.min(m.from, m.to), Math.max(m.from, m.to), words, duration)
    const len = to - from
    if (len < MOMENT_MIN_S || len > (m.kind === 'hook' ? HOOK_MAX_S : MOMENT_MAX_S)) continue
    const twin = kept.find((k) => k.kind === m.kind && Math.min(k.to, to) - Math.max(k.from, from) > 0.6 * Math.min(k.to - k.from, len))
    // With speech the line comes from the transcript, so it is exact however long the moment is.
    const line = words.length ? spokenLine(words, from, to) : m.line.trim().slice(0, 400)
    if (twin) { if (m.strength > twin.strength) Object.assign(twin, { from, to, title: m.title, line, strength: m.strength, why: m.why, board: m.board }); continue }
    kept.push({ id: id(), from, to, kind: m.kind, title: m.title, line, strength: m.strength as 1 | 2 | 3, why: m.why, board: m.board })
  }
  const best = [...kept].sort((a, b) => b.strength - a.strength || a.from - b.from).slice(0, MAX_MOMENTS)
  return { summary: parsed.data.summary.trim(), language: parsed.data.language.trim(), moments: best.sort((a, b) => a.from - b.from) }
}

/** How a reading counts on a clip card: all moments, and how many of them can open a clip. */
export function momentCount(moments: Moment[]) {
  return { all: moments.length, hooks: moments.filter((m) => m.kind === 'hook').length, strong: moments.filter((m) => m.strength === 3).length }
}
