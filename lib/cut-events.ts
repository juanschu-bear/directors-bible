import { z } from 'zod'

/**
 * Director's Cut: the cut reports what it does as a row of small events.
 * The page folds them into 1 picture of the cutting room. The same fold runs live and in playback.
 * Everything here is pure, so the browser and the tests share it.
 */
export const CUT_STEPS = ['material', 'listen', 'select', 'pauses', 'timeline', 'music', 'check', 'deliver'] as const
export type CutStep = (typeof CUT_STEPS)[number]
/** The kind of material each step works on. Its colour is the same on every page: picture, voice, music, the finished film. */
export const STEP_KIND: Record<CutStep, 'pic' | 'voice' | 'music' | 'made'> = { material: 'pic', listen: 'voice', select: 'voice', pauses: 'voice', timeline: 'pic', music: 'music', check: 'made', deliver: 'made' }
export type Lang = 'de' | 'en' | 'es'
/** Text written by the cut: 1 string for all languages, or 1 per language. */
export type Txt = string | Partial<Record<Lang, string>>
export const say = (t: Txt | null | undefined, lang: Lang): string => (!t ? '' : typeof t === 'string' ? t : t[lang] ?? t.en ?? t.de ?? t.es ?? '')

export const cutEventInput = z.object({
  step: z.enum(CUT_STEPS),
  kind: z.string().regex(/^[a-z_]{1,24}$/),
  data: z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 20_000, 'event_too_large').default({}),
  /** Seconds since the cut began. Left out, the server takes its own clock. */
  t: z.number().min(0).max(86_400).optional(),
}).strict()
export type CutEvent = { seq: number; step: CutStep; kind: string; data: Record<string, unknown>; t: number }

export type PicBlock = { at: number; dur: number; frame: string | null; card: string | null; mark: 'bad' | 'fixed' | null; clip: string | null }
export type Span = { at: number; dur: number }
/** A caption set into the film, and a sound effect laid under it. */
export type Caption = { at: number; text: Txt; behind: boolean }
export type Fx = { at: number; label: Txt }
export type MixMove = { from: number; to: number; db: number; why: Txt }
export type CutState = {
  step: CutStep | null
  /** What takes long right now (a render); the next event clears it. */
  busy: Txt | null
  log: { seq: number; text: Txt; step: CutStep }[]
  clips: { key: string; frame: string | null }[]
  voice: { peaks: number[]; duration: number } | null
  sentences: { t: number; text: string; use: 0 | 1 | 2 | null }[]
  gaps: [number, number][]
  /** The pauses already cut out, by their place in `gaps`. */
  gone: number[]
  tightened: number | null
  duration: number
  pic: PicBlock[]
  sound: Span[]
  narr: Span[]
  music: { name: Txt; example: boolean; bpm: number | null } | null
  mix: [number, number][]
  moves: MixMove[]
  caps: Caption[]
  fx: Fx[]
  snapped: boolean
  peak: { t: number; label: Txt } | null
  loudness: { lufs: number; target: number } | null
  sheet: { frame: string | null; mark: 'bad' | 'fixed' | null }[] | null
  monitor: { frame: string | null; frames: string[]; card: string | null }
  delivered: { variantId: string | null; title: string; duration: number; format: string; frame: string | null } | null
}
export const emptyCut = (): CutState => ({
  step: null, busy: null, log: [], clips: [], voice: null, sentences: [], gaps: [], gone: [], tightened: null, duration: 0, pic: [], sound: [], narr: [],
  music: null, mix: [], moves: [], caps: [], fx: [], snapped: false, peak: null, loudness: null, sheet: null, monitor: { frame: null, frames: [], card: null }, delivered: null,
})

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback)
const str = (v: unknown) => (typeof v === 'string' ? v : null)
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const txt = (v: unknown): Txt => (typeof v === 'string' ? v : (Object.fromEntries(Object.entries(obj(v)).filter(([k, x]) => ['de', 'en', 'es'].includes(k) && typeof x === 'string')) as Txt))
const pair = (v: unknown): [number, number] | null => (Array.isArray(v) && v.length === 2 && v.every((x) => typeof x === 'number') ? [v[0], v[1]] : null)
const pairs = (v: unknown) => list(v).map(pair).filter((p): p is [number, number] => p !== null)

/** Folds 1 event into the picture. An event of an unknown kind only moves the step, so an older page survives a newer cut. */
export function applyCut(s: CutState, e: CutEvent): CutState {
  const d = e.data
  const next: CutState = { ...s, step: e.step, busy: null }
  switch (e.kind) {
    case 'busy': return { ...next, busy: txt(d.text) }
    case 'log': return { ...next, log: [...s.log, { seq: e.seq, text: txt(d.text), step: e.step }] }
    case 'clips': return { ...next, clips: [...s.clips, ...list(d.items).map(obj).map((c, i) => ({ key: str(c.key) ?? `c${s.clips.length + i}`, frame: str(c.frame) }))] }
    case 'voice': return { ...next, voice: { peaks: list(d.peaks).map((p) => Math.max(0, Math.min(1, num(p)))), duration: num(d.duration) } }
    case 'sentences': return { ...next, sentences: [...s.sentences, ...list(d.items).map(obj).map((x) => ({ t: num(x.t), text: str(x.text) ?? '', use: null }))] }
    case 'use': {
      const sentences = s.sentences.slice()
      for (const u of list(d.items).map(obj)) {
        const i = num(u.i, -1), use = num(u.use, 1)
        if (sentences[i]) sentences[i] = { ...sentences[i], use: use === 0 ? 0 : use === 2 ? 2 : 1 }
      }
      return { ...next, sentences }
    }
    case 'gaps': return { ...next, gaps: [...s.gaps, ...pairs(d.items)] }
    case 'gap_cut': { const i = num(d.i, -1); return s.gaps[i] && !s.gone.includes(i) ? { ...next, gone: [...s.gone, i] } : next }
    case 'tighten': return { ...next, tightened: num(d.removed) }
    case 'timeline': return { ...next, duration: num(d.duration) }
    case 'place': {
      const span = { at: num(d.at), dur: num(d.dur) }
      if (d.lane === 'sound') return { ...next, sound: [...s.sound, span] }
      if (d.lane === 'voice') return { ...next, narr: [...s.narr, span] }
      const frame = str(d.frame), card = str(d.card)
      return { ...next, pic: [...s.pic, { ...span, frame, card, mark: null, clip: str(d.clip) }], monitor: frame || card ? { frame, frames: [], card: frame ? null : card } : s.monitor }
    }
    case 'music': return { ...next, music: { name: txt(d.name), example: d.example === true, bpm: typeof d.bpm === 'number' ? d.bpm : null } }
    case 'mix': return { ...next, mix: pairs(d.points) }
    case 'mix_point': { const p = pair([num(d.t, NaN), num(d.level, NaN)]); return p && p.every(Number.isFinite) ? { ...next, mix: [...s.mix, p] } : next }
    case 'move': return { ...next, moves: [...s.moves, { from: num(d.from), to: num(d.to), db: num(d.db), why: txt(d.why) }] }
    case 'caption': return { ...next, caps: [...s.caps, { at: num(d.at), text: txt(d.text), behind: d.behind === true }] }
    case 'fx': return { ...next, fx: [...s.fx, { at: num(d.at), label: txt(d.label) }] }
    case 'snap': return { ...next, snapped: true }
    case 'peak': return { ...next, peak: { t: num(d.t), label: txt(d.label) } }
    case 'loudness': return { ...next, loudness: { lufs: num(d.lufs), target: num(d.target, -14) } }
    case 'sheet': return { ...next, sheet: list(d.frames).map((f) => ({ frame: str(f), mark: null })) }
    case 'flag': {
      if (!s.sheet) return next
      const i = num(d.i, -1), sheet = s.sheet.slice()
      if (sheet[i]) sheet[i] = { frame: str(d.frame) ?? sheet[i].frame, mark: d.ok === true ? 'fixed' : 'bad' }
      return { ...next, sheet }
    }
    case 'trim': {
      const i = num(d.index, -1), pic = s.pic.slice()
      if (pic[i]) pic[i] = { ...pic[i], at: num(d.at, pic[i].at), dur: Math.max(0, num(d.dur, pic[i].dur)) }
      return { ...next, pic }
    }
    case 'replace': {
      const i = num(d.index, -1), pic = s.pic.slice()
      if (pic[i]) pic[i] = { ...pic[i], frame: str(d.frame) ?? pic[i].frame, mark: d.ok === false ? 'bad' : 'fixed' }
      return { ...next, pic }
    }
    case 'frame': return { ...next, sheet: null, monitor: { frame: str(d.frame), frames: [], card: str(d.card) } }
    // A piece of the film is cut: the monitor shows its picture.
    case 'cut_part': { const b = s.pic[num(d.index, -1)]; return b ? { ...next, sheet: null, monitor: { frame: b.frame, frames: [], card: b.frame ? null : b.card } } : next }
    // The next video of the same order gets the table: its own timeline, the material and the voice stay.
    case 'clear': return { ...next, duration: num(d.duration), pic: [], sound: [], narr: [], mix: [], moves: [], caps: [], fx: [], snapped: false, peak: null, loudness: null, sheet: null, delivered: null, monitor: { frame: null, frames: [], card: null } }
    case 'play': return { ...next, sheet: null, monitor: { frame: null, frames: list(d.frames).map(str).filter((f): f is string => f !== null), card: null } }
    case 'deliver': return { ...next, sheet: null, delivered: { variantId: str(d.variantId), title: str(d.title) ?? '', duration: num(d.duration), format: str(d.format) ?? '', frame: str(d.frame) } }
    default: return next
  }
}
export const foldCut = (events: CutEvent[], upTo = events.length) => events.slice(0, upTo).reduce(applyCut, emptyCut())

/** Every picture an event points at. Events carry storage paths; the page gets links in their place. */
export function mapFrames(data: Record<string, unknown>, swap: (path: string) => string | null): Record<string, unknown> {
  const out: Record<string, unknown> = { ...data }
  if (typeof out.frame === 'string') out.frame = swap(out.frame)
  if (Array.isArray(out.frames)) out.frames = out.frames.map((f) => (typeof f === 'string' ? swap(f) : null))
  if (Array.isArray(out.items)) out.items = out.items.map((x) => (x && typeof x === 'object' && !Array.isArray(x) && typeof (x as { frame?: unknown }).frame === 'string' ? { ...x, frame: swap((x as { frame: string }).frame) } : x))
  return out
}
export function framePaths(data: Record<string, unknown>): string[] {
  const found: string[] = []
  mapFrames(data, (p) => { found.push(p); return p })
  return found
}

/** How fast a playback runs: as it happened, fast, or as fast as the eye can follow. */
export const PACES = ['real', 'fast', 'turbo'] as const
export type Pace = (typeof PACES)[number]
/** Per pace: how much the real gaps shrink, and the shortest and longest wait between 2 events in milliseconds. */
const PACE: Record<Pace, [shrink: number, min: number, max: number]> = { real: [1, 110, 2200], fast: [14, 62, 240], turbo: [32, 34, 110] }
/** Playback keeps the rhythm of the real cut but never makes anyone wait: long thinking shrinks, bursts stay readable. */
export function waitBefore(events: CutEvent[], i: number, pace: Pace = 'real') {
  const [shrink, min, max] = PACE[pace]
  if (i <= 0) return Math.min(250, max)
  const gap = ((events[i].t - events[i - 1].t) * 1000) / shrink
  return Math.max(min, Math.min(max, gap))
}
/** How long a director takes for 1 walk at a pace, so he has arrived before the next event calls him. */
export const walkMs = (pace: Pace) => ({ real: 440, fast: 170, turbo: 110 })[pace]
/** Music level as a filled curve over the timeline, 1000 units wide and 100 high; level 1 is full, 0 is silent. */
export function mixPath(points: [number, number][], duration: number) {
  if (points.length === 0 || duration <= 0) return ''
  const xy = points.map(([t, level]) => `${(Math.max(0, Math.min(duration, t)) / duration * 1000).toFixed(1)},${(92 - Math.max(0, Math.min(1, level)) * 78).toFixed(1)}`)
  // The curve ends where its last point is: a level that is still being set does not reach the end of the film yet.
  return `M${xy[0].split(',')[0]},100 L${xy.join(' L')} L${xy[xy.length - 1].split(',')[0]},100 Z`
}
export const clock = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}` }
