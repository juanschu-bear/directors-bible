import type { Moment } from '../moments/shared'
import { CAPTION_STYLES, type CaptionStyle } from './captions'

/**
 * The plan of a series: which stretches of which clips become which clip, before anything is cut.
 * Pure and deterministic: the same moments and settings always give the same plan, so the plan shown is the plan rendered.
 */
export const FORMATS = { '9:16': { width: 1080, height: 1920 }, '1:1': { width: 1080, height: 1080 }, '16:9': { width: 1920, height: 1080 } } as const
export type Format = keyof typeof FORMATS
export type Fit = 'cover' | 'frame'
export type SeriesSettings = { count: number; minS: number; maxS: number; format: Format; fit: Fit; styles: CaptionStyle[]; musicId: string | null; musicGain: number; clipIds: string[] }
export type PlanClip = { id: string; duration: number; speech: boolean; moments: Moment[] }
export type PlanPart = { clipId: string; momentId: string; from: number; to: number }
export type PlanItem = { title: string; board: string; parts: PlanPart[]; style: CaptionStyle; duration: number; score: number; kind: 'talk' | 'montage'; variantOf: number | null }

export const SERIES_LIMITS = { minCount: 1, maxCount: 60, minS: 6, maxS: 90 } as const
/** In a montage no single picture stays longer than this: the cut keeps moving. */
const MONTAGE_SHOT_S = 4.5
/** Moments closer than this are joined into 1 stretch instead of a jump cut. */
const JOIN_GAP_S = 1

const len = (parts: { from: number; to: number }[]) => parts.reduce((n, p) => n + (p.to - p.from), 0)
const round = (n: number) => Math.round(n * 100) / 100
const OPENERS = new Set(['hook'])
const STRONG_OPENERS = new Set(['question', 'contrast', 'number'])

/** Parts in order, with neighbouring moments of the same clip joined into 1 stretch. */
function join(parts: PlanPart[]): PlanPart[] {
  const out: PlanPart[] = []
  for (const p of parts) {
    const last = out.at(-1)
    if (last && last.clipId === p.clipId && p.from >= last.from && p.from - last.to <= JOIN_GAP_S) last.to = Math.max(last.to, p.to)
    else out.push({ ...p })
  }
  return out
}

/** How much 2 plans show the same seconds, as a share of the shorter one. */
export function overlap(a: PlanPart[], b: PlanPart[]) {
  let shared = 0
  for (const x of a) for (const y of b) if (x.clipId === y.clipId) shared += Math.max(0, Math.min(x.to, y.to) - Math.max(x.from, y.from))
  return shared / Math.max(0.01, Math.min(len(a), len(b)))
}

type Candidate = Omit<PlanItem, 'style' | 'variantOf'>

/** A talking clip: a sentence that opens, then what follows it, or a strong moment that carries a clip alone. */
function talk(clip: PlanClip, s: SeriesSettings): Candidate[] {
  const ms = [...clip.moments].sort((a, b) => a.from - b.from)
  const out: Candidate[] = []
  const part = (m: Moment): PlanPart => ({ clipId: clip.id, momentId: m.id, from: m.from, to: m.to })
  const push = (opener: Moment, more: Moment[], bonus = 0) => {
    const parts = join([opener, ...more].map(part))
    const d = len(parts)
    if (d < s.minS - 0.01 || d > s.maxS + 0.01) return
    out.push({ title: opener.title, board: opener.board ?? '', parts, duration: round(d), score: opener.strength * 2 + more.reduce((n, m) => n + m.strength, 0) + bonus, kind: 'talk' })
  }
  const openers = ms.filter((m) => OPENERS.has(m.kind) || (STRONG_OPENERS.has(m.kind) && m.strength === 3 && m.to - m.from <= 12))
  for (const o of openers) {
    // What comes right after the opener, moment by moment, until the clip is long enough.
    const after = ms.filter((m) => m.from >= o.to - 0.1 && m.id !== o.id && !OPENERS.has(m.kind))
    const chain: Moment[] = []
    for (const m of after) {
      if (len(join([o, ...chain, m].map(part))) > s.maxS + 0.01) break
      chain.push(m)
      if (len(join([o, ...chain].map(part))) >= s.minS) { push(o, [...chain], 1); break }
    }
    // The opener and 1 strong moment from later in the clip, with a jump cut between them.
    for (const m of after) if (m.strength >= 2) push(o, [m])
  }
  // Strong moments that carry a clip on their own.
  for (const m of ms) if (m.strength >= 2 && !OPENERS.has(m.kind)) push(m, [])
  return out
}

/** Clips without speech: a montage of the strongest pictures and peaks, each kept short, from as many clips as there are. */
function montage(clips: PlanClip[], s: SeriesSettings): Candidate[] {
  const pool = clips.flatMap((c) => c.moments.filter((m) => m.kind === 'visual' || m.kind === 'peak' || m.strength >= 2).map((m) => ({ clip: c, m })))
    .sort((a, b) => b.m.strength - a.m.strength || a.m.from - b.m.from)
  const out: Candidate[] = []
  for (let start = 0; start < pool.length; start++) {
    const parts: PlanPart[] = []
    const used = new Set<string>()
    for (let k = 0; k < pool.length && len(parts) < s.minS; k++) {
      const { clip, m } = pool[(start + k) % pool.length]
      if (used.has(m.id)) continue
      const room = s.maxS - len(parts)
      const d = Math.min(m.to - m.from, MONTAGE_SHOT_S, room)
      if (d < 1) break
      // The middle of a moment is where its picture is strongest.
      const from = round(Math.max(m.from, (m.from + m.to) / 2 - d / 2))
      parts.push({ clipId: clip.id, momentId: m.id, from, to: round(from + d) })
      used.add(m.id)
    }
    const d = len(parts)
    if (d < s.minS - 0.01 || d > s.maxS + 0.01) continue
    const first = pool[start].m
    out.push({ title: first.title, board: first.board ?? '', parts, duration: round(d), score: parts.length + pool[start].m.strength * 2, kind: 'montage' })
  }
  return out
}

export function planSeries(clips: PlanClip[], s: SeriesSettings): PlanItem[] {
  const styles = s.styles.length ? s.styles : [CAPTION_STYLES[0]]
  const speaking = clips.filter((c) => c.speech && c.moments.length)
  const silent = clips.filter((c) => !c.speech && c.moments.length)
  const candidates = [...speaking.flatMap((c) => talk(c, s)), ...(silent.length ? montage(silent, s) : [])]
    .sort((a, b) => b.score - a.score || a.duration - b.duration)
  // The best plans that show something new: a plan that repeats most of the seconds of a better one is left out.
  const picked: Candidate[] = []
  for (const c of candidates) {
    if (picked.length >= s.count) break
    if (picked.some((p) => overlap(p.parts, c.parts) > 0.7)) continue
    picked.push(c)
  }
  const items: PlanItem[] = picked.map((c, i) => ({ ...c, style: styles[i % styles.length], variantOf: null }))
  // When the material holds fewer different clips than ordered, the best ones come again in another caption style.
  if (styles.length > 1) {
    for (let pass = 1; items.length < s.count && pass < styles.length; pass++) {
      for (let i = 0; i < picked.length && items.length < s.count; i++) items.push({ ...picked[i], parts: picked[i].parts.map((p) => ({ ...p })), style: styles[(i + pass) % styles.length], variantOf: i })
    }
  }
  return items
}
