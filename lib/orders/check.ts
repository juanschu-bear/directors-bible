import { z } from 'zod'
import { CHECK_AREAS, type CheckArea, type CheckFinding, type SelfCheck } from './check-shared'

/**
 * What the render measured on the finished file: its real length next to the planned one, whether it has sound, where it falls silent,
 * where the picture is black or stands still, and the light of the picture twice a second (average brightness 0 to 255, and the share
 * of pure white in percent). A part that could not be measured is missing.
 */
const span = z.object({ from: z.number(), to: z.number() })
export const rawCheckSchema = z.object({
  planned: z.number(), length: z.number().optional(), audio: z.boolean().optional(),
  silences: z.array(span).optional(), blacks: z.array(span).optional(), freezes: z.array(span).optional(),
  light: z.array(z.tuple([z.number(), z.number()])).optional(),
})
export type RawCheck = z.infer<typeof rawCheckSchema>

export type CheckContext = {
  /** Loudness the film ended at, null when it could not be measured. */
  lufs: number | null; target: number
  /** Somebody speaks in the film; music lies under it. */
  speech: boolean; music: boolean
  /** Captions were ordered, and how many caption lines the film was given. */
  captions: boolean; captionLines: number
  /** The video has word blocks, and where blocks could not be set, in seconds of the film. */
  blocks: boolean; missedBlocks: number[]
  /** Where a picture or a graphic fills the frame: a still or a white graphic is meant there. */
  pictures: { from: number; to: number }[]
}

export const CHECK_LIMITS = {
  /** Shorter than planned by more than this many seconds is told; by more than half, it is serious. */
  short: 0.5,
  /** A silence this long inside a film where somebody speaks, without music under it. */
  silence: 1.5,
  /** Louder or quieter than the target by more than this many loudness units. */
  loudness: 3,
  /** Black for this long is told, for 1 second or more it is serious. */
  black: 0.5, blackSerious: 1,
  /** A picture that stands still for this long outside a picture or graphic. */
  frozen: 2.5,
  /** This share of pure white, in percent, for 1 second or more; and an average brightness under this for 2 seconds or more. */
  white: 6, whiteFor: 1, dark: 22, darkFor: 2,
  /** No more findings of 1 kind than this: the worst ones are told. */
  perKind: 2,
} as const

const r1 = (n: number) => Math.round(n * 10) / 10
const inside = (at: number, to: number, list: { from: number; to: number }[]) => list.some((p) => Math.min(to, p.to) - Math.max(at, p.from) > (to - at) / 2)
/** Stretches of the light samples (2 per second) for which `hit` holds, as seconds with the strongest value in them. */
function runs(light: [number, number][], hit: (s: [number, number]) => boolean, value: (s: [number, number]) => number) {
  const out: { from: number; to: number; peak: number }[] = []
  let open: { from: number; peak: number } | null = null
  light.forEach((s, i) => {
    if (hit(s)) { open ??= { from: i / 2, peak: value(s) }; open.peak = Math.max(open.peak, value(s)) }
    else if (open) { out.push({ ...open, to: i / 2 }); open = null }
  })
  if (open) out.push({ ...(open as { from: number; peak: number }), to: light.length / 2 })
  return out
}

/** What the measurements say, as findings: each with its second, the figure its sentence names, and whether the video can go out like this. */
export function measuredFindings(raw: RawCheck, c: CheckContext): CheckFinding[] {
  const L = CHECK_LIMITS, out: CheckFinding[] = [], total = raw.length ?? raw.planned
  const worst = <T extends { from: number; to: number }>(list: T[]) => [...list].sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, L.perKind).sort((a, b) => a.from - b.from)
  if (raw.length !== undefined && raw.length < raw.planned - L.short) out.push({ kind: 'length', area: 'length', level: raw.length < raw.planned / 2 ? 'serious' : 'note', at: null, n: r1(raw.planned - raw.length) })
  // Sound: none at all, silent nearly all the way through, or silent for a stretch while somebody should be heard.
  const silences = (raw.silences ?? []).map((s) => ({ from: Math.max(0, s.from), to: Math.min(total, s.to) })).filter((s) => s.to > s.from)
  const silent = silences.reduce((n, s) => n + (s.to - s.from), 0)
  if (raw.audio === false || (raw.audio && total > 0 && silent > total * 0.9)) out.push({ kind: 'nosound', area: 'sound', level: 'serious', at: null })
  else {
    if (c.speech && !c.music) for (const s of worst(silences.filter((x) => x.to - x.from >= L.silence && x.from > 0.3 && x.to < total - 0.3))) out.push({ kind: 'silence', area: 'sound', level: 'note', at: r1(s.from), n: r1(s.to - s.from) })
    if (c.lufs !== null && Math.abs(c.lufs - c.target) > L.loudness) out.push({ kind: c.lufs < c.target ? 'quiet' : 'loud', area: 'sound', level: 'note', at: null })
  }
  const blacks = (raw.blacks ?? []).filter((b) => b.to - b.from >= L.black)
  for (const b of worst(blacks)) out.push({ kind: 'black', area: 'picture', level: b.to - b.from >= L.blackSerious ? 'serious' : 'note', at: r1(b.from), n: r1(b.to - b.from) })
  const isBlack = (from: number, to: number) => inside(from, to, blacks)
  for (const f of worst((raw.freezes ?? []).filter((x) => x.to - x.from >= L.frozen && !inside(x.from, x.to, c.pictures) && !isBlack(x.from, x.to)))) out.push({ kind: 'frozen', area: 'picture', level: 'note', at: r1(f.from), n: r1(f.to - f.from) })
  const light = raw.light ?? []
  const bright = runs(light, (s) => s[1] >= L.white, (s) => s[1]).filter((x) => x.to - x.from >= L.whiteFor && !inside(x.from, x.to, c.pictures))
  for (const b of [...bright].sort((a, x) => x.peak - a.peak).slice(0, L.perKind).sort((a, x) => a.from - x.from)) out.push({ kind: 'bright', area: 'picture', level: 'note', at: r1(b.from), n: Math.round(b.peak) })
  const dark = runs(light, (s) => s[0] < L.dark, (s) => 255 - s[0]).filter((x) => x.to - x.from >= L.darkFor && !isBlack(x.from, x.to) && !inside(x.from, x.to, c.pictures))
  for (const d of worst(dark)) out.push({ kind: 'dark', area: 'picture', level: 'note', at: r1(d.from) })
  if (c.captions && c.captionLines === 0) out.push({ kind: 'captions', area: 'captions', level: 'note', at: null })
  for (const at of c.missedBlocks.slice(0, 3)) out.push({ kind: 'block', area: 'blocks', level: 'note', at: r1(at) })
  return out
}

/**
 * The director's own findings from looking at the film, as he answered: at most 4, each on a second of the film, each 1 short sentence.
 * What he sees is always a hint: only a measurement holds a video back.
 */
const seenSchema = z.object({ findings: z.array(z.object({ at: z.number().nullable().catch(null), text: z.string().trim().min(3) })) })
export function seenFindings(answer: unknown, duration: number): CheckFinding[] | null {
  const read = seenSchema.safeParse(answer)
  if (!read.success) return null
  return read.data.findings.slice(0, 4).map((f) => ({ kind: 'seen' as const, area: 'look' as const, level: 'note' as const, at: f.at === null ? null : r1(Math.min(Math.max(0, f.at), Math.max(0, duration - 0.1))), text: f.text.replace(/\s+/g, ' ').slice(0, 180) }))
}

/** The whole check of 1 video: the areas that were looked into in full (a measurement that broke off leaves its area out), and everything found. */
export function selfCheck(o: { measured: CheckFinding[]; seen: CheckFinding[] | null; looked: number; raw: RawCheck; captions: boolean; blocks: boolean }): SelfCheck {
  const areas: CheckArea[] = CHECK_AREAS.filter((a) => (a === 'length' ? o.raw.length !== undefined : a === 'sound' ? o.raw.audio === false || (o.raw.audio === true && !!o.raw.silences) : a === 'picture' ? !!o.raw.light && !!o.raw.blacks && !!o.raw.freezes : a === 'captions' ? o.captions : a === 'blocks' ? o.blocks : o.seen !== null && o.looked > 0))
  return { looked: o.seen === null ? 0 : o.looked, areas, findings: [...o.measured, ...(o.seen ?? [])] }
}

/** A stored check, read back: anything that does not fit is treated as no check. */
const findingSchema = z.object({
  kind: z.enum(['length', 'nosound', 'silence', 'quiet', 'loud', 'black', 'frozen', 'bright', 'dark', 'captions', 'block', 'seen']), area: z.enum(CHECK_AREAS), level: z.enum(['serious', 'note']),
  at: z.number().nullable(), n: z.number().optional(), text: z.string().optional(),
})
const storedSchema = z.object({ looked: z.number(), areas: z.array(z.enum(CHECK_AREAS)), findings: z.array(findingSchema) })
export const readCheck = (stored: unknown): SelfCheck | null => { const r = storedSchema.safeParse(stored); return r.success ? r.data : null }
