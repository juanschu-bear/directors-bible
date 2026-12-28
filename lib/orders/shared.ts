import { z } from 'zod'
import type { Word } from '../moments/shared'
import { CAPTION_STYLES, type CaptionStyle } from '../series/captions'
import { FORMATS, type Format } from '../series/plan'

/**
 * Orders of the order window. Clips and a wish go in, the system writes down what it understood (the spec),
 * the cloud director plans the cut and renders every version. Everything here is pure, so the browser, the workflow and the tests share it.
 */
export const TARGETS = ['cut', 'series', 'gallery'] as const
export type Target = (typeof TARGETS)[number]
export const ORDER_FORMATS = Object.keys(FORMATS) as Format[]
export const LENGTHS = ['full', 60, 30, 15] as const
/** Files 1 order may make: videos × lengths × formats × styles. The cloud renders several at once. */
export const MAX_OUTPUTS = 120
/** Different videos the director cuts in 1 order (per clip when every clip is cut on its own). */
export const MAX_VIDEOS = 12
export type Lang = 'de' | 'en' | 'es'

export const orderSpec = z.object({
  target: z.enum(TARGETS),
  formats: z.array(z.enum(ORDER_FORMATS as [Format, ...Format[]])).min(1).max(3),
  /** 'full' keeps everything that carries; a number is the longest a version may run, in seconds. The first of `lengths` when there are several. */
  length: z.union([z.literal('full'), z.number().int().min(10).max(180)]),
  /** Several lengths: every video comes in each; a shorter one tells the same story with fewer sentences. */
  lengths: z.array(z.union([z.literal('full'), z.number().int().min(10).max(180)])).min(1).max(4).optional(),
  /** Several clips: every clip on its own, or the best of all of them in 1 film. */
  group: z.enum(['each', 'together']),
  /** How many different videos: each its own moments and its own first line. Formats, lengths and styles are versions of every video. */
  videos: z.number().int().min(1).max(MAX_VIDEOS).default(1),
  /** No style means no captions. More than 1 style means 1 version per style. */
  captions: z.array(z.enum(CAPTION_STYLES)).max(3),
  pauses: z.boolean(),
  zoom: z.boolean(),
  broll: z.boolean(),
  /** Big words between the room and the speaker: the person is cut out frame by frame where a word stands. */
  behind: z.boolean(),
  musicId: z.uuid().nullable(),
  /** For a series: how many clips. */
  count: z.number().int().min(1).max(30),
  summary: z.string().max(400),
  suggestions: z.array(z.object({ style: z.enum(CAPTION_STYLES), why: z.string().max(90) })).max(4),
}).strict()
export type OrderSpec = z.infer<typeof orderSpec>

export const DEFAULT_SPEC: OrderSpec = { target: 'cut', formats: ['9:16'], length: 'full', group: 'each', videos: 1, captions: ['glow'], pauses: true, zoom: true, broll: false, behind: false, musicId: null, count: 8, summary: '', suggestions: [] }

/** A length as the model may write it: 60, "60", "60 s", "60 Sekunden", "full", "ganz", "completo". Anything else is no length. */
export function readLength(v: unknown): 'full' | number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? v : null
  if (typeof v !== 'string') return null
  if (/^\s*(full|ganz|ganzes|komplett|completo|completa|entero)/i.test(v)) return 'full'
  const n = /(\d+(?:[.,]\d+)?)/.exec(v)
  if (!n) return null
  const value = Number(n[1].replace(',', '.'))
  return /min/i.test(v) ? value * 60 : value
}

/** What the model gives back when it reads the wish. Loose on purpose: anything missing falls back to the defaults, anything unknown is dropped. */
export const understoodSchema = z.object({
  target: z.enum(TARGETS).catch('cut'),
  formats: z.array(z.string()).catch([]),
  length: z.unknown().optional().transform((v) => readLength(v) ?? 'full'),
  lengths: z.array(z.unknown()).optional().catch([]).transform((list) => (list ?? []).map(readLength).filter((l): l is 'full' | number => l !== null)),
  group: z.enum(['each', 'together']).catch('each'),
  videos: z.number().catch(1),
  captions: z.array(z.string()).catch([]),
  pauses: z.boolean().catch(true),
  zoom: z.boolean().catch(true),
  broll: z.boolean().catch(false),
  behind: z.boolean().catch(false),
  music: z.string().nullable().catch(null),
  count: z.number().catch(8),
  summary: z.string().catch(''),
  suggestions: z.array(z.object({ style: z.string(), why: z.string() })).catch([]),
  /** What the wish itself names. A wish on a finished video changes only these; the rest stays as the video is. */
  asked: z.object({ formats: z.boolean().catch(false), length: z.boolean().catch(false), captions: z.boolean().catch(false) }).catch({ formats: false, length: false, captions: false }),
})

/** The model's reading of the wish, made into a spec that is always valid. */
export function toSpec(raw: z.infer<typeof understoodSchema>, ctx: { musicIds: string[]; clips: number }): OrderSpec {
  const styles = new Set<string>(CAPTION_STYLES)
  const formats = [...new Set(raw.formats.filter((f): f is Format => (ORDER_FORMATS as string[]).includes(f)))].slice(0, 3)
  const captions = [...new Set(raw.captions.filter((s): s is CaptionStyle => styles.has(s)))].slice(0, 3)
  const suggestions = raw.suggestions.filter((s): s is { style: CaptionStyle; why: string } => styles.has(s.style)).slice(0, 4).map((s) => ({ style: s.style, why: s.why.slice(0, 90) }))
  const one = (l: 'full' | number): OrderLength => (l === 'full' ? 'full' : Math.max(10, Math.min(180, Math.round(l))))
  const lengths = sortLengths([...(raw.lengths.length ? raw.lengths : [raw.length]).map(one)])
  return fitSpec(orderSpec.parse({
    target: raw.target,
    formats: formats.length ? formats : ['9:16'],
    length: lengths[0],
    ...(lengths.length > 1 && raw.target === 'cut' ? { lengths } : {}),
    group: ctx.clips > 1 ? raw.group : 'each',
    videos: Math.max(1, Math.min(MAX_VIDEOS, Math.round(raw.videos) || 1)),
    captions,
    pauses: raw.pauses, zoom: raw.zoom, broll: raw.broll, behind: raw.behind,
    musicId: raw.music && ctx.musicIds.includes(raw.music) ? raw.music : null,
    count: Math.max(1, Math.min(30, Math.round(raw.count))),
    summary: raw.summary.slice(0, 400),
    suggestions,
  }), ctx.clips)
}

export type OrderLength = 'full' | number
/** Longest first, each length once: the director plans the longest and makes the shorter ones from it. */
export function sortLengths(list: OrderLength[]): OrderLength[] {
  const uniq = [...new Set(list)].slice(0, 4)
  return uniq.sort((a, b) => (a === 'full' ? -1 : b === 'full' ? 1 : b - a))
}
/** The lengths an order makes; older orders have only `length`. */
export const lengthsOf = (spec: OrderSpec): OrderLength[] => (spec.target === 'cut' && spec.lengths?.length ? sortLengths(spec.lengths) : [spec.length])
const LENGTH_FULL: Record<Lang, string> = { de: 'ganz', en: 'full', es: 'completo' }
export const lengthName = (l: OrderLength, lang: Lang) => (l === 'full' ? LENGTH_FULL[lang] : `${l} s`)

const FORMAT_NAMES: Record<Lang, Record<Format, string>> = {
  de: { '9:16': 'Hoch 9:16', '16:9': 'Quer 16:9', '1:1': 'Quadrat 1:1' },
  en: { '9:16': 'Vertical 9:16', '16:9': 'Landscape 16:9', '1:1': 'Square 1:1' },
  es: { '9:16': 'Vertical 9:16', '16:9': 'Horizontal 16:9', '1:1': 'Cuadrado 1:1' },
}
export const formatName = (f: Format, lang: Lang) => FORMAT_NAMES[lang][f]

export type OrderOutput = { key: string; clips: number[]; video?: number; length?: OrderLength; format: Format; style: CaptionStyle | null; title: string; status: 'queued' | 'rendering' | 'ready' | 'failed'; variantId: string | null; duration: number | null; error: string | null; /** Its pictures were changed since it was cut. */ changed?: boolean }

const VIDEO_WORD: Record<Lang, string> = { de: 'Video', en: 'Video', es: 'Video' }
/** The groups of clips the director cuts: every clip on its own, or all of them in 1 film. */
export const groupsOf = (spec: OrderSpec, clips: number) => (spec.group === 'together' && clips > 1 ? [Array.from({ length: clips }, (_, i) => i)] : Array.from({ length: clips }, (_, i) => [i]))
/** Versions every video comes in: formats × caption styles × lengths, for every group of clips. */
export const perVideo = (spec: OrderSpec, clips: number) => spec.formats.length * Math.max(1, spec.captions.length) * lengthsOf(spec).length * groupsOf(spec, clips).length
/** The most videos that still fit the limit of files per order. */
export const maxVideosFor = (spec: OrderSpec, clips: number) => Math.max(1, Math.min(MAX_VIDEOS, Math.floor(MAX_OUTPUTS / perVideo(spec, clips))))
/** An order made to fit: lengths longest first with `length` as the first of them, and no more videos than the limit allows. */
export function fitSpec(spec: OrderSpec, clips: number): OrderSpec {
  if (spec.target !== 'cut') return { ...spec, lengths: undefined }
  const lengths = lengthsOf(spec)
  const next: OrderSpec = { ...spec, length: lengths[0], lengths: lengths.length > 1 ? lengths : undefined }
  return { ...next, videos: Math.min(next.videos ?? 1, maxVideosFor(next, clips)) }
}
/** How many different videos an order makes, before formats and styles. */
export const videoCount = (spec: OrderSpec, clips: number) => (spec.target === 'cut' ? Math.min(groupsOf(spec, clips).length * (spec.videos ?? 1), MAX_OUTPUTS) : spec.target === 'series' ? spec.count : clips)

/** Every file an order makes, with the name it carries in the gallery: the clip's name, the number of the video when there are several, the format, and the style when there are several. */
export function outputsOf(spec: OrderSpec, clipNames: string[], lang: Lang, styleNames: Partial<Record<CaptionStyle, string>> = {}): OrderOutput[] {
  const groups = groupsOf(spec, clipNames.length)
  const styles: (CaptionStyle | null)[] = spec.captions.length ? spec.captions : [null]
  const n = Math.max(1, spec.videos ?? 1)
  const lengths = lengthsOf(spec)
  const out: OrderOutput[] = []
  for (const g of groups) for (let v = 0; v < n; v++) for (const l of lengths) for (const f of spec.formats) for (const s of styles) {
    const name = g.length > 1 ? clipNames[g[0]] + (lang === 'de' ? ' und mehr' : lang === 'es' ? ' y más' : ' and more') : clipNames[g[0]]
    const title = [name, n > 1 ? `${VIDEO_WORD[lang]} ${v + 1}` : null, lengths.length > 1 ? lengthName(l, lang) : null, formatName(f, lang), styles.length > 1 && s ? styleNames[s] ?? s : null].filter(Boolean).join(', ')
    out.push({ key: `${g.join('+')}|${v}|${l}|${f}|${s ?? 'none'}`, clips: g, video: v, length: l, format: f, style: s, title: title.slice(0, 120), status: 'queued', variantId: null, duration: null, error: null })
  }
  return out.slice(0, MAX_OUTPUTS)
}

/** The transcript in sentences, as the director plans with them: a new sentence at an end mark, at a pause longer than 0.6 s, or after 14 words. */
export type Sentence = { from: number; to: number; text: string; words: Word[] }
export function sentences(words: Word[]): Sentence[] {
  const out: Sentence[] = []
  for (const w of words) {
    const last = out.at(-1), prev = last?.words.at(-1)
    if (last && prev && w.t - prev.e <= 0.6 && !/[.?!…]$/.test(prev.w) && last.words.length < 14) { last.words.push(w); last.to = w.e; last.text += ' ' + w.w } else out.push({ from: w.t, to: w.e, text: w.w, words: [w] })
  }
  return out
}

/** How a picture sits over the speaker: filling the frame, above the speaker, with the speaker small in a circle, or a graphic instead of footage. */
export const PICTURE_FORMS = ['full', 'split', 'circle', 'graphic'] as const
export type PictureForm = (typeof PICTURE_FORMS)[number]
/** Where a picture comes from: a listed clip, another moment of the speaking clip, a search in the free database, a graphic, or nothing found yet. */
export const PICTURE_KINDS = ['clip', 'same', 'search', 'graphic', 'gap'] as const
export type PictureKind = (typeof PICTURE_KINDS)[number]
export const graphicSchema = z.object({ type: z.enum(['number', 'quote', 'card']).catch('quote'), text: z.string().trim().min(1).max(48), sub: z.string().trim().max(64).catch('') })
export type Graphic = z.infer<typeof graphicSchema>
/** 1 picture of the plan, chosen from what the whole video says: what it must carry, why it fits, where it comes from and how it sits. */
export const pictureSchema = z.object({
  at: z.number().int().min(0),
  kind: z.enum(PICTURE_KINDS).catch('clip'),
  clip: z.number().int().min(0).optional().catch(undefined),
  from: z.number().min(0).catch(0),
  /** Where the subject sits across the picture, 0 left to 1 right: for another moment of the speaking clip, where the listener is. */
  x: z.number().min(0).max(1).optional().catch(undefined),
  dur: z.number().min(1).max(6).catch(3),
  form: z.enum(PICTURE_FORMS).catch('full'),
  idea: z.string().max(200).catch(''),
  why: z.string().max(240).catch(''),
  query: z.string().max(80).optional().catch(undefined),
  graphic: graphicSchema.optional().catch(undefined),
  alts: z.array(z.object({ clip: z.number().int().min(0), from: z.number().min(0).catch(0) })).max(3).catch([]),
  /** How plainly the picture shows what its sentence says, 1 to 5, as the director rates it: under MIN_FIT it is left out. */
  fit: z.number().int().min(1).max(5).optional().catch(undefined),
  /** The generation job that is making this picture, while it runs. */
  job: z.string().optional().catch(undefined),
})
export type Picture = z.infer<typeof pictureSchema>
/** A picture over the speaker has to show what is said; a loose symbol (a beer tap for "a cultivated lifestyle") makes the video worse. */
export const MIN_FIT = 4
/** The pictures that stay: graphics always, footage only when the director rated it at least MIN_FIT. Without a rating it stays. */
export const fittingPictures = (broll: Picture[]) => broll.filter((b) => b.kind === 'graphic' || b.kind === 'gap' || b.fit === undefined || b.fit >= MIN_FIT)
/** What the whole video is about and the sections it moves through, read from the full transcript before any picture is chosen. */
export const storySchema = z.object({ about: z.string().max(320).catch(''), beats: z.array(z.object({ name: z.string().trim().min(1).max(48), at: z.number().int().min(0) })).max(6).catch([]) })
export type Story = z.infer<typeof storySchema>

/** The music over 1 sentence: louder, quieter, or silent. */
export const MUSIC_LEVELS = ['up', 'down', 'off'] as const
export type MusicLevel = (typeof MUSIC_LEVELS)[number]

/**
 * 1 kept sentence. Set after the plan, for a version narrower than its clip: x, where its speaker stands (0 left to 1 right), u when that
 * could not be seen; f, a sharper picture of the moment; z, how close the frame goes (1 wide, 1.4 medium, 2 close); room, the whole picture
 * instead of 1 person; angle, a generated new camera angle of the sentence (its clip, the second of the source it starts at, how far
 * its picture lags behind the voice, and off when the sentence went back to the original); angleJob while that angle is being made;
 * d, what the director had chosen before the first change by hand, so the plan can show where it was overruled.
 * Set by a note on a place of the finished video: off, the sentence is left out (it can come back); mus, the music over it; fix, words its
 * captions spell differently than the reading heard them.
 */
export const keepSchema = z.object({
  clip: z.number().int().min(0), s: z.number().int().min(0),
  x: z.number().min(0).max(1).optional(), u: z.boolean().optional(), f: z.string().max(300).optional(),
  z: z.number().min(1).max(2.5).optional(), room: z.boolean().optional(),
  angle: z.object({ clip: z.number().int().min(0), from: z.number().min(0), lag: z.number().min(-1).max(1), off: z.boolean().optional() }).optional(),
  angleJob: z.string().max(60).optional(),
  d: z.object({ x: z.number().min(0).max(1).optional(), z: z.number().min(1).max(2.5).optional(), room: z.boolean().optional() }).optional(),
  off: z.boolean().optional().catch(undefined), mus: z.enum(MUSIC_LEVELS).optional().catch(undefined),
  fix: z.array(z.object({ w: z.string().max(40), to: z.string().max(40) })).max(8).optional().catch(undefined),
})
export type Keep = z.infer<typeof keepSchema>

/**
 * 1 line of a word block behind the head: kept sentence `at`, the words as they are said there ("" when the sentence has no block, after it
 * was taken out by hand), and whether it is the main word of its block. A sentence holds 1 block. d is the main word the director had
 * chosen in the sentence, kept on every line of it from the first change by hand on (null: the director had chosen no block there).
 */
export const behindSchema = z.object({ at: z.number().int().min(0), w: z.string().trim().max(40).catch(''), d: z.string().max(40).nullable().optional().catch(undefined), main: z.boolean().optional().catch(undefined) })
export type Behind = z.infer<typeof behindSchema>
/** The plan the model writes for 1 version: which sentences stay in which order, where to move in on the speaker, where a picture covers the speaker. */
export const cutPlanSchema = z.object({
  title: z.string().max(70).catch(''),
  keep: z.array(keepSchema).min(1).max(400),
  zoom: z.array(z.number().int().min(0)).max(200).catch([]),
  broll: z.array(pictureSchema).max(24).catch([]),
  story: storySchema.optional().catch(undefined),
  crop: z.array(z.object({ clip: z.number().int().min(0), mode: z.enum(['cover', 'frame']), x: z.number().min(0).max(1) })).max(40).catch([]),
  /** Indexes into keep, most important first: shorter versions keep the first ones that fit. */
  rank: z.array(z.number().int().min(0)).max(400).optional().catch(undefined),
  /** Word blocks behind the head: the lines of each kept sentence that stand big between the room and the speaker. */
  behind: z.array(behindSchema).max(60).optional().catch(undefined),
  /** The title the director had written, kept from the first change by hand on. */
  title0: z.string().max(70).optional().catch(undefined),
})
export type CutPlan = z.infer<typeof cutPlanSchema>

/**
 * A shorter version of the same video: the opening stays when it fits (it holds people), then the most important sentences as long as
 * the finished cut still fits, played in the order of the long version. Each candidate is measured as the real cut, with the pauses the
 * order keeps, so the version never runs over and loses a whole stretch. Zooms and covering pictures move with their sentences.
 */
export function shorterPlan(plan: CutPlan, clips: CutClip[], maxS: number, o: { pauses: boolean; zoom: boolean; broll: boolean }): CutPlan {
  const valid = (i: number) => Number.isInteger(i) && i >= 0 && i < plan.keep.length
  const order = [...new Set([0, ...(plan.rank ?? []).filter(valid), ...plan.keep.map((_, i) => i)])].filter(valid)
  const build = (picked: number[]): CutPlan => {
    const chosen = [...picked].sort((a, b) => a - b)
    const map = new Map(chosen.map((old, i) => [old, i]))
    return {
      title: plan.title,
      keep: chosen.map((i) => plan.keep[i]),
      zoom: plan.zoom.filter((z) => map.has(z)).map((z) => map.get(z)!),
      broll: plan.broll.filter((b) => map.has(b.at)).map((b) => ({ ...b, at: map.get(b.at)! })),
      // A section starts at its first sentence that is still in the shorter version.
      ...(plan.story ? { story: { about: plan.story.about, beats: plan.story.beats.map((b) => ({ name: b.name, at: chosen.findIndex((old) => old >= b.at) })).filter((b, i, all) => b.at >= 0 && all.findIndex((x) => x.at === b.at) === i) } } : {}),
      crop: plan.crop,
      rank: (plan.rank ?? []).filter((r) => map.has(r)).map((r) => map.get(r)!),
      ...(plan.behind ? { behind: plan.behind.filter((b) => map.has(b.at)).map((b) => ({ ...b, at: map.get(b.at)! })) } : {}),
    }
  }
  const fits = (picked: number[]) => partsLength(cutParts(build(picked), clips, { ...o, maxS: null })) <= maxS
  const picked: number[] = []
  for (const i of order) if (fits([...picked, i])) picked.push(i)
  // Not even 1 sentence fits: the opening goes in and the cut decides, as before.
  return build(picked.length ? picked : [order[0] ?? 0])
}

export type CutClip = { duration: number; words: Word[]; sentences: Sentence[]; video: boolean }
/** 1 stretch of the finished film: from where in which clip, how close, and maybe a covering picture from another clip with the voice going on underneath. */
export type CutPart = { source: number; from: number; to: number; zoom?: number; /** The speaker's place in the clip, when the cut follows who speaks. */ x?: number; /** The whole picture for this piece. */ fit?: 'frame'; cover?: { source: number; from: number; form?: Exclude<PictureForm, 'graphic'>; x?: number }; graphic?: Graphic & { circle: boolean }; pic?: number; /** The kept sentence it belongs to. */ keep?: number }
const PAD_IN = 0.08, PAD_OUT = 0.15, ZOOM = 1.12
const r3 = (n: number) => Math.round(n * 1000) / 1000
const tidy = (p: CutPart): CutPart => ({ ...p, from: r3(p.from), to: r3(p.to), ...(p.cover ? { cover: { ...p.cover, from: r3(p.cover.from) } } : {}) })

/**
 * Turns the model's plan into exact parts of the film. The model only names sentences; every cut lands on a word boundary,
 * pauses inside a sentence are taken out when the order asks for it, and the film never runs longer than the order allows.
 */
export function cutParts(plan: CutPlan, clips: CutClip[], o: { pauses: boolean; zoom: boolean; broll: boolean; maxS: number | null }): CutPart[] {
  const keep = plan.keep.filter((k) => clips[k.clip]?.sentences[k.s])
  const zoomed = new Set(o.zoom ? plan.zoom : [])
  // A sentence with a picture keeps its own stretch, so the picture finds it even where sentences would run together.
  const pictured = new Set(o.broll ? plan.broll.map((b) => b.at) : [])
  type Span = CutPart & { keep: number; ang?: NonNullable<Keep['angle']> }
  // How close a sentence is framed: its own choice, otherwise the director's move in on the speaker.
  const zoomOf = (i: number, k: Keep) => (k.room ? undefined : k.z !== undefined ? (k.z > 1.01 ? k.z : undefined) : zoomed.has(i) ? ZOOM : undefined)
  const spans: Span[] = []
  keep.forEach((k, i) => {
    if (k.off) return
    const c = clips[k.clip], s = c.sentences[k.s]
    const pieces: Word[][] = [[]]
    for (const w of s.words) { const cur = pieces.at(-1)!, prev = cur.at(-1); if (o.pauses && prev && w.t - prev.e > 0.6) pieces.push([w]); else cur.push(w) }
    const ang = k.angle && !k.angle.off ? k.angle : undefined
    for (const p of pieces) {
      if (!p.length) continue
      const from = Math.max(0, p[0].t - PAD_IN), to = Math.min(c.duration, p.at(-1)!.e + PAD_OUT)
      const last = spans.at(-1)
      // Without cutting pauses, sentences that follow each other in the clip stay 1 stretch with their natural pause.
      const joins = last && last.source === k.clip && (o.pauses ? from - last.to < 0.2 : keep[i - 1]?.clip === k.clip && keep[i - 1]?.s === k.s - 1 && !keep[i - 1]?.off) && from >= last.from
      // A change of speaker is a cut of its own: the framing jumps to the other person instead of sliding across the room.
      // A sentence with its own camera angle, or with the whole room, stays its own stretch as well.
      const same = (last?.zoom ?? 1) === (zoomOf(i, k) ?? 1) && last?.x === k.x && !!last?.fit === !!k.room && (!(ang || last?.ang) || last?.keep === i)
      if (joins && same && (!pictured.has(i) || last.keep === i)) { last.to = Math.max(last.to, to); continue }
      // Padding must never play a word twice: a stretch that follows its neighbour in the same clip starts where that one ends.
      // Where pauses stay and only the zoom, the picture or the speaker changes, the new stretch takes the pause along, so nothing is lost.
      const start = (joins && !o.pauses) || (last && last.source === k.clip && from < last.to && from >= last.from) ? last!.to : from
      const z = zoomOf(i, k)
      if (to - start > 0.05) spans.push({ source: k.clip, from: start, to, keep: i, ...(z ? { zoom: z } : {}), ...(k.x !== undefined ? { x: k.x } : {}), ...(k.room ? { fit: 'frame' as const } : {}), ...(ang ? { ang } : {}) })
    }
  })
  // The film stops at the last whole stretch that still fits.
  let total = 0
  const fitted = o.maxS === null ? spans : spans.filter((s) => (total += s.to - s.from) <= o.maxS! + 0.5)
  // A sentence with a generated angle shows that clip over the speaker, shifted by the lag its picture has behind the voice.
  // Where the angle reaches, in seconds of the source: from its start (a few frames before its first frame start at that frame) to its end.
  const reach = (s: Span) => {
    if (!s.ang) return null
    const a = s.ang.from - s.ang.lag, b = a + (clips[s.ang.clip]?.duration ?? 0) - 0.04
    return b - a > 0.3 ? { a: a - 0.3, b } : null
  }
  const one = (s: Span, from: number, to: number, angle: boolean): CutPart => {
    const cover: CutPart['cover'] | undefined = angle && s.ang ? { source: s.ang.clip, from: r3(Math.max(0, from - s.ang.from + s.ang.lag)), form: 'full' } : undefined
    return { source: s.source, from, to, keep: s.keep, ...(s.zoom && !cover ? { zoom: s.zoom } : {}), ...(s.x !== undefined ? { x: s.x } : {}), ...(s.fit && !cover ? { fit: s.fit } : {}), ...(cover ? { cover } : {}) }
  }
  // A sentence with a generated angle shows it as far as it reaches (a 3 second angle covers the start of a long sentence); the rest
  // of the stretch keeps the speaker as framed.
  const part = (s: Span, from = s.from, to = s.to): CutPart[] => {
    const r = reach(s)
    if (!r || to <= r.a + 0.3 || from >= r.b - 0.3) return [one(s, from, to, false)]
    const a = r.a - from > 0.3 ? r.a : from, b = Math.min(to, r.b)
    const mid = one(s, a, b, true)
    if (mid.cover!.from + (b - a) > (clips[s.ang!.clip]?.duration ?? 0) + 0.05) return [one(s, from, to, false)]
    return [...(a > from ? [one(s, from, a, false)] : []), mid, ...(to - b > 0.02 ? [one(s, b, to, false)] : [])]
  }
  if (!o.broll || !plan.broll.length) return fitted.flatMap((s) => part(s)).map(tidy)
  // A picture lies over the stretch of its sentence, from a moment in, for as long as the sentence lasts, while the voice goes on.
  const out: CutPart[] = []
  const used = new Set<number>()
  for (const s of fitted) {
    const j = plan.broll.findIndex((x, k) => !used.has(k) && x.at === s.keep && pictureFits(x, s, clips))
    const b = plan.broll[j], len = s.to - s.from
    if (!b || len < 2) { out.push(...part(s)); continue }
    used.add(j)
    const start = Math.min(0.4, len / 4)
    const shown = asGraphic(b)
    const dur = Math.min(b.dur, len - start - 0.2, shown ? Infinity : clips[b.clip!].duration - b.from)
    out.push(...part(s, s.from, s.from + start))
    out.push({ source: s.source, from: s.from + start, to: s.from + start + dur, keep: s.keep, pic: j, ...(s.x !== undefined ? { x: s.x } : {}), ...(shown ? { graphic: { ...shown, circle: true } } : { cover: { source: b.clip!, from: b.from, form: b.form === 'graphic' ? 'full' : b.form, ...(b.x !== undefined ? { x: b.x } : {}) } }) })
    if (s.from + start + dur < s.to - 0.05) out.push(...part(s, s.from + start + dur, s.to))
  }
  return out.map(tidy)
}

/** The graphic a picture shows instead of footage: a graphic of its own, or the fallback of a search that found nothing. */
export function asGraphic(b: Picture): Graphic | null {
  if (b.kind === 'graphic' || b.kind === 'gap' || b.kind === 'search') return b.graphic ?? null
  return null
}
/** A picture can lie over a stretch when its footage exists and is long enough, or when it is a graphic. Another moment of the speaking clip must be far from what is being said. */
function pictureFits(b: Picture, s: { source: number; from: number }, clips: CutClip[]) {
  if (asGraphic(b)) return true
  if (b.kind !== 'clip' && b.kind !== 'same') return false
  const c = b.clip === undefined ? undefined : clips[b.clip]
  if (!c?.video || b.from + 1 > c.duration) return false
  if (b.clip === s.source) return b.kind === 'same' && Math.abs(b.from - s.from) >= 3
  return true
}

/** How long a film of these parts runs. */
export const partsLength = (parts: { from: number; to: number }[]) => Math.round(parts.reduce((n, p) => n + p.to - p.from, 0) * 100) / 100

/**
 * Material without speech, or no planned stretch that fits: the clips play whole, one after the other, as long as the order allows in all.
 * With several videos, the material is split into equal windows and video i plays window i, so no 2 videos show the same thing.
 */
export function wholeParts(durations: number[], maxS: number | null, video = 0, videos = 1): CutPart[] {
  const total = durations.reduce((a, b) => a + b, 0)
  const start = (total * video) / videos
  let left = Math.min(maxS ?? Infinity, (total * (video + 1)) / videos - start)
  const out: CutPart[] = []
  let at = 0
  for (const [i, d] of durations.entries()) {
    const from = Math.max(0, start - at)
    at += d
    if (from >= d || left < 0.5) continue
    const len = Math.min(d - from, left)
    if (len > 0) { out.push({ source: i, from: r3(from), to: r3(from + len) }); left -= len }
  }
  return out
}

/** A gallery title from a file name: no long hex codes, no "merged", no underscores. */
export function cleanTitle(name: string, fallback = 'Video') {
  const t = name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\b[0-9a-f]{8,}\b/gi, ' ').replace(/\bmerged\b/gi, ' ').replace(/\s+/g, ' ').trim()
  return (t.length >= 3 ? t : fallback).slice(0, 120)
}

/** Pictures taken out of the clips while planning, with the second they show: the cutting table shows the real picture of every piece. */
export type OrderFrames = Record<string, { t: number; path: string }[]>
/** The picture of a clip closest before a second, so every piece on the timeline shows what is really in it at that moment. */
export function frameAt(frames: OrderFrames, clipId: string, t: number) {
  const list = frames[clipId] ?? []
  if (!list.length) return null
  let best = list[0]
  for (const f of list) if (f.t <= t + 0.3) best = f
  return best.path
}

/**
 * The framing of every kept sentence in the order the film plays them, so a narrow version follows the speaker without jitter.
 * Where the speaker couldn't be found, the last framing of that clip stays; a move smaller than `min` of the picture's width stays put.
 */
export function steadyFraming(list: { clip: number; x: number | null }[], base: (clip: number) => number, min = 0.08): number[] {
  const last = new Map<number, number>()
  // Before the first sentence of a clip with a found speaker, the framing waits on that speaker instead of the middle of the room.
  const first = new Map<number, number>()
  for (const { clip, x } of list) if (x !== null && !first.has(clip)) first.set(clip, x)
  return list.map(({ clip, x }) => {
    const prev = last.get(clip) ?? first.get(clip) ?? base(clip)
    const next = x === null || Math.abs(x - prev) < min ? prev : x
    last.set(clip, next)
    return Math.round(next * 1000) / 1000
  })
}

/**
 * How a clip fills a version of another shape. A version wider than the clip (a vertical clip in 16:9) shows the whole picture
 * over a blurred copy of itself; filling it would cut a thin band out of the face. A version narrower than the clip is framed as
 * the director chose. Clips of about the same shape simply fill the frame.
 */
export function fitFor(clip: { width: number; height: number }, out: { width: number; height: number }, crop?: { mode: 'cover' | 'frame'; x: number }): { fit: 'cover' | 'frame'; x: number } {
  const clipAr = clip.width / Math.max(1, clip.height), outAr = out.width / Math.max(1, out.height)
  if (outAr > clipAr + 0.1) return { fit: 'frame', x: 0.5 }
  if (outAr < clipAr - 0.1 && crop) return { fit: crop.mode, x: crop.x }
  return { fit: 'cover', x: 0.5 }
}

/** The finished video a wish is about: what it is now. length and style are undefined when the video doesn't say (an older upload). */
export type FromVideo = { title: string; format: Format; duration: number; length?: OrderLength; style?: CaptionStyle | null }

/**
 * A wish on a finished video changes only what it names. The format, the length and the caption style the wish leaves alone stay as
 * the video has them. Gives back the order and what had to be put back (empty when the model already kept them).
 */
export function keepVideo(spec: OrderSpec, asked: { formats: boolean; length: boolean; captions: boolean }, from: FromVideo, clips: number) {
  const back: ('formats' | 'length' | 'captions')[] = []
  let next = spec
  if (spec.target !== 'gallery' && !asked.formats && (spec.formats.length !== 1 || spec.formats[0] !== from.format)) { next = { ...next, formats: [from.format] }; back.push('formats') }
  if (spec.target === 'cut' && !asked.length && from.length !== undefined) {
    const now = lengthsOf(next)
    if (now.length !== 1 || now[0] !== from.length) { next = { ...next, length: from.length, lengths: undefined }; back.push('length') }
  }
  if (spec.target !== 'gallery' && !asked.captions && from.style !== undefined) {
    const want = from.style ? [from.style] : []
    // A series always carries captions: a video without them keeps whatever the series chose.
    if (!(spec.target === 'series' && !want.length) && (next.captions.length !== want.length || next.captions.some((c, i) => c !== want[i]))) { next = { ...next, captions: want }; back.push('captions') }
  }
  return { spec: back.length ? fitSpec(next, clips) : spec, back }
}
