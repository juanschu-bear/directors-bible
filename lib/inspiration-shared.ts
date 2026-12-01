import { z } from 'zod'
import type { Ground } from './knowledge-shared'

/** Limits of 1 inspiration: the browser cuts still frames onto contact sheets and puts them, and the video, straight into storage. */
export const SHEET_LIMIT = 8
export const SHEET_BYTES = 1400 * 1024
export const VIDEO_LIMIT = 500 * 1024 * 1024
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const

/** How the still frames of 1 video are laid onto contact sheets: about 1 frame per second, in reading order. */
export function sheetPlan(width: number, height: number, span: number) {
  const [cols, rows, tileW] = height > width ? [5, 3, 304] : [3, 4, 512]
  const tileH = Math.round(tileW * height / width / 2) * 2
  const perSheet = cols * rows
  const count = Math.min(perSheet * SHEET_LIMIT, Math.max(perSheet, Math.round(span)))
  const sheets = Array.from({ length: Math.ceil(count / perSheet) }, (_, i) => ({ w: cols * tileW, h: Math.min(rows, Math.ceil((count - i * perSheet) / cols)) * tileH }))
  return { cols, rows, tileW, tileH, perSheet, count, sheets }
}

/** Prices in US dollars as the providers list them (read on 2026-12-01): the writing model per million tokens, listening per hour of sound. */
export type Prices = { input: number; output: number; soundHour: number }
export const PRICES: Prices = { input: 2, output: 10, soundHour: 0.2 }
/** The longest answers the 2 questions of an analysis may give, in tokens. Both together must fit into 1 request with time to spare. */
export const ANSWER_LIMIT = { breakdown: 9000, pitches: 3000, ideas: 5000 } as const
/** What writing only the ideas again will roughly cost: no pictures, just the finished breakdown as reading. */
export const estimateIdeasCost = (prices: Prices = PRICES) => ({ low: (14000 * prices.input + 2600 * prices.output) / 1e6, high: (22000 * prices.input + 4400 * prices.output) / 1e6, sound: 0 })
/**
 * What 1 analysis will roughly cost. An image costs 1 token per 28 by 28 pixels, at most 4784.
 * The video is taken apart in a 1st question and the ideas are written in a 2nd one that reads the 1st answer; both answers are kept short on purpose.
 */
export function estimateCost(sheets: { w: number; h: number }[], seconds: number, sound: boolean, prices: Prices = PRICES) {
  const images = sheets.reduce((n, s) => { const scale = Math.min(1, 2576 / Math.max(s.w, s.h)); return n + Math.min(4784, Math.ceil(s.w * scale / 28) * Math.ceil(s.h * scale / 28)) }, 0)
  const input = images + 1800 + (sound ? Math.round(seconds * 4) : 0)
  const usd = (out: number) => (input * prices.input + out * prices.output) / 1e6, ideas = estimateIdeasCost(prices)
  return { low: usd(2800) + ideas.low, high: usd(6500) + ideas.high, sound: sound ? seconds / 3600 * prices.soundHour : 0 }
}
/** What 1 finished analysis did cost, from the tokens the model reported. */
export const actualCost = (input: number, output: number, soundSeconds = 0, prices: Prices = PRICES) => (input * prices.input + output * prices.output) / 1e6 + soundSeconds / 3600 * prices.soundHour
export const money = (usd: number, lang: string) => new Intl.NumberFormat(lang, { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: usd < 0.1 ? 3 : 2 }).format(usd)

/** A place in the video, in seconds. Older analyses wrote "1:05"; both are read. */
export function toSeconds(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null
  if (typeof v !== 'string') return null
  const m = v.trim().match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})(?:[.,]\d+)?$/) ?? null
  if (m) return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
  const n = Number(v.replace(/s$/i, '').replace(',', '.'))
  return v.trim() !== '' && Number.isFinite(n) && n >= 0 ? Math.round(n * 10) / 10 : null
}
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

export const slotRequest = z.object({
  projectId: z.uuid(),
  sheets: z.number().int().min(1).max(SHEET_LIMIT),
  video: z.object({ type: z.enum(VIDEO_TYPES), size: z.number().int().positive().max(VIDEO_LIMIT) }).optional(),
}).strict()

export const inspirationRequest = z.object({
  id: z.uuid(),
  projectId: z.uuid(),
  title: z.string().trim().min(1).max(160),
  liked: z.string().trim().max(2000).default(''),
  voice: z.string().trim().max(4000).default(''),
  language: z.enum(['de', 'en', 'es']),
  duration: z.number().positive().max(3600),
  frames: z.number().int().positive().max(200),
  sheets: z.number().int().min(1).max(SHEET_LIMIT),
  video: z.boolean().default(false),
  /** Also listen to what is said. Only possible when the video was stored and a voice account is connected. */
  sound: z.boolean().default(false),
  /** The part of the file that is the film, in seconds. A screen recording often starts or ends with something else. */
  from: z.number().min(0).max(3600).default(0),
  to: z.number().positive().max(3600).optional(),
}).strict().refine((v) => v.to === undefined || (v.to > v.from && v.to <= v.duration + 1), 'invalid_range')
/** `ideas` asks for the ideas to be written anew although there are some. */
export const retryRequest = z.object({ id: z.uuid(), ideas: z.boolean().default(false) }).strict()

/* ───────── What an analysis contains ─────────
   Everything the model writes is read leniently: a text that is too long is clipped, a list that is too long is cut,
   a part that is missing stays empty. 1 sloppy answer must never cost a whole analysis. The same readers read what was
   stored, so reading twice gives the same result. */
export type Point = { text: string; at: number | null }
export type TranscriptLine = { at: number | null; end?: number | null; speaker: string; text: string }
export type Breakdown = {
  summary: string
  hook: { what: string; why: string; at: number | null } | null
  whyItWorks: Point[]
  structure: { at: number | null; what: string; job: string }[]
  camera: string; figures: string; world: string; captions: string; rhythm: string; sound: string
  lines: { at: number | null; text: string; why: string }[]
  psychology: { name: string; how: string; at: number | null }[]
  weak: string[]
  formula: string[]
  takeaways: Point[]
  /** 2 to 3 categories this video could be sorted into, as proposals. */
  categories: string[]
}
export type Idea = { /** The way of thinking this idea was written from, when the round of minds wrote it. */ mind: string; title: string; hook: string; concept: string; figures: { name: string; stands: string }[]; resolution: string; world: string; from: { seen: string; at: number | null; became: string }[]; firstShots: string[] }
export type Heard = 'yes' | 'no' | 'failed'
/** What is known about the film itself, written before the model is asked, so a 2nd try never has to start from nothing. */
export type InspirationMeta = { video: boolean; range: [number, number] | null; listen: boolean; startedAt: string | null; heard: Heard | null; transcript: TranscriptLine[] }
export type InspirationAnalysis = Breakdown & { ideas: Idea[] } & InspirationMeta

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' && Number.isFinite(v) ? String(v) : '')
const rec = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {})
const list = <T>(v: unknown, max: number, read: (item: unknown) => T | null): T[] => (Array.isArray(v) ? v : []).map(read).filter((x): x is T => x !== null).slice(0, max)
const SHORT = 700, LONG = 3200
const texts = (v: unknown, max: number) => list(v, max, (x) => str(x, SHORT) || null)
/** A point with the place in the video it rests on. A bare sentence is a point without a place. */
const points = (v: unknown, key: string, max: number) => list<Point>(v, max, (x) => {
  if (typeof x === 'string') return x.trim() ? { text: x.trim().slice(0, SHORT), at: null } : null
  const o = rec(x), text = str(o.text ?? o[key], SHORT)
  return text ? { text, at: toSeconds(o.at) } : null
})

/** Short names only, each once. */
export const readCategories = (v: unknown): string[] => [...new Set(list(v, 6, (x) => str(x, 40) || null))].slice(0, 3)

export function readBreakdown(v: unknown): Breakdown {
  const o = rec(v), hook = rec(o.hook), what = str(hook.what, SHORT)
  return {
    summary: str(o.summary, LONG),
    hook: what ? { what, why: str(hook.why, SHORT), at: toSeconds(hook.at) } : null,
    whyItWorks: points(o.whyItWorks, 'point', 12),
    structure: list(o.structure, 30, (x) => { const b = rec(x), w = str(b.what, SHORT); return w ? { at: toSeconds(b.at), what: w, job: str(b.job, SHORT) } : null }),
    camera: str(o.camera, LONG), figures: str(o.figures, LONG), world: str(o.world, LONG), captions: str(o.captions, LONG), rhythm: str(o.rhythm, LONG), sound: str(o.sound, LONG),
    lines: list(o.lines, 8, (x) => { const l = rec(x), t = str(l.text, 240); return t ? { at: toSeconds(l.at), text: t, why: str(l.why, SHORT) } : null }),
    psychology: list(o.psychology, 8, (x) => { const p = rec(x), name = str(p.name, 80); return name ? { name, how: str(p.how, SHORT), at: toSeconds(p.at) } : null }),
    weak: texts(o.weak, 6),
    formula: texts(o.formula, 10),
    takeaways: points(o.takeaways, 'rule', 12),
    categories: readCategories(o.categories),
  }
}
export function readIdeas(v: unknown): Idea[] {
  return list(Array.isArray(v) ? v : rec(v).ideas, 5, (x) => {
    const o = rec(x), title = str(o.title, 120), concept = str(o.concept, LONG)
    if (!title || !concept) return null
    return {
      mind: str(o.mind, 80), title, hook: str(o.hook, SHORT), concept,
      figures: list(o.figures, 8, (f) => { const g = rec(f), name = str(g.name, 80); return name ? { name, stands: str(g.stands, SHORT) } : null }),
      resolution: str(o.resolution, SHORT), world: str(o.world, SHORT),
      from: list(o.from, 6, (f) => { const g = rec(f), seen = str(g.seen, SHORT); return seen ? { seen, at: toSeconds(g.at), became: str(g.became, SHORT) } : null }),
      firstShots: texts(o.firstShots, 5),
    }
  })
}
export function readMeta(v: unknown): InspirationMeta {
  const o = rec(v), r = Array.isArray(o.range) && o.range.length === 2 && o.range.every((n) => typeof n === 'number' && Number.isFinite(n)) ? ([o.range[0], o.range[1]] as [number, number]) : null
  return {
    video: o.video === true,
    range: r,
    // Rows written before this was recorded do not say whether the sound was wanted; then it is listened to when that is possible.
    listen: o.listen !== false,
    startedAt: typeof o.startedAt === 'string' ? o.startedAt : null,
    heard: o.heard === 'yes' || o.heard === 'no' || o.heard === 'failed' ? o.heard : null,
    transcript: list<TranscriptLine>(o.transcript, 400, (x) => { const l = rec(x), text = str(l.text, 1200); return text ? { at: toSeconds(l.at), end: toSeconds(l.end), speaker: str(l.speaker, 40), text } : null }),
  }
}
/** A stored analysis as the page shows it, or nothing while the breakdown is not written yet. */
export function readAnalysis(v: unknown): InspirationAnalysis | null {
  const breakdown = readBreakdown(v)
  if (!breakdown.summary || breakdown.whyItWorks.length === 0) return null
  return { ...breakdown, ideas: readIdeas(rec(v).ideas), ...readMeta(v) }
}

/** What is kept in the row: the breakdown and the ideas as far as they exist, and what is known about the film. `readAnalysis` reads it back. */
export const packAnalysis = (meta: InspirationMeta, breakdown: Breakdown | null, ideas: Idea[]) => ({ ...(breakdown ?? {}), ideas, video: meta.video, range: meta.range, listen: meta.listen, startedAt: meta.startedAt, heard: meta.heard, transcript: meta.transcript })

/** The model answers with 1 JSON value; anything around it (a code fence, a stray sentence) is dropped. */
function jsonIn(text: string): unknown {
  // An object is the usual answer, a bare list a tolerated one: whichever opens first is tried first.
  const spans = ([['{', '}'], ['[', ']']] as const).map(([open, close]) => [text.indexOf(open), text.lastIndexOf(close)] as const).filter(([a, b]) => a >= 0 && b > a).sort((x, y) => x[0] - y[0])
  for (const [a, b] of spans) { try { return JSON.parse(text.slice(a, b + 1)) } catch { /* try the next span */ } }
  throw new Error('answer_not_json')
}
export function parseBreakdown(text: string): Breakdown {
  const b = readBreakdown(jsonIn(text))
  if (!b.summary || b.whyItWorks.length === 0) throw new Error('breakdown_empty')
  return b
}
/** The categories an ideas answer proposes, if it does. */
export const parseCategories = (text: string): string[] => { try { return readCategories(rec(jsonIn(text)).categories) } catch { return [] } }
export function parseIdeas(text: string): Idea[] {
  const ideas = readIdeas(jsonIn(text))
  if (ideas.length === 0) throw new Error('ideas_empty')
  return ideas
}

/**
 * An answer that stops in the middle (the model ran into its limit, or time ran out) is not thrown away:
 * everything up to the last complete member is kept and the open brackets are closed.
 * Gives a complete answer back unchanged, and nothing when there is nothing to keep.
 */
export function closeJson(text: string): string | null {
  const start = text.search(/[{[]/)
  if (start < 0) return null
  const open: string[] = [], cuts: [number, string][] = []
  let inString = false, escaped = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (c === '\\') escaped = true
      else if (c === '"') { inString = false; cuts.push([i + 1, open.join('')]) }
      continue
    }
    if (c === '"') inString = true
    else if (c === '{') open.push('}')
    else if (c === '[') open.push(']')
    else if (c === '}' || c === ']') { open.pop(); if (open.length === 0) return text.slice(start, i + 1); cuts.push([i + 1, open.join('')]) }
    else if (c === ',') cuts.push([i, open.join('')])
  }
  // From the end backwards: the 1st cut that leaves valid JSON keeps the most.
  for (let k = cuts.length - 1; k >= 0 && k >= cuts.length - 60; k--) {
    const [at, rest] = cuts[k], candidate = text.slice(start, at) + [...rest].reverse().join('')
    try { JSON.parse(candidate); return candidate } catch { /* an unfinished member: cut further back */ }
  }
  return null
}
const rescued = <T>(text: string, read: (complete: string) => T): T | null => { const closed = closeJson(text); if (!closed) return null; try { return read(closed) } catch { return null } }
/** What a cut-off breakdown had already written, if that is enough to stand on its own. */
export const rescueBreakdown = (text: string) => rescued(text, parseBreakdown)
/** The ideas a cut-off answer had finished. An idea that stops before its resolution is left out. */
export const rescueIdeas = (text: string) => rescued(text, (t) => { const whole = parseIdeas(t).filter((i) => i.resolution); if (whole.length === 0) throw new Error('ideas_empty'); return whole })

/** Words with their times become spoken lines: a new line at every change of speaker, long pause, or after about 12 seconds. */
export function transcriptLines(words: { text: string; start?: number | null; end?: number | null; type?: string | null; speaker_id?: string | null }[]): TranscriptLine[] {
  const out: TranscriptLine[] = []
  let cur: TranscriptLine | null = null, last = 0
  for (const w of words) {
    if (w.type === 'spacing') { if (cur) cur.text += w.text; continue }
    const start = w.start ?? last, end = w.end ?? start, speaker = (w.speaker_id ?? '').replace(/^speaker_/, '')
    if (!cur || cur.speaker !== speaker || start - last > 0.9 || start - (cur.at ?? 0) > 12) { cur = { at: Math.round(start * 10) / 10, end, speaker, text: '' }; out.push(cur) }
    cur.text += w.text; cur.end = Math.round(end * 10) / 10; last = end
  }
  return out.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim().slice(0, 1200) })).filter((l) => l.text).slice(0, 400)
}

/** 1 idea as the text that goes into the first writing step. */
export function ideaText(idea: Idea) {
  const figures = idea.figures.map((f) => `- ${f.name}: ${f.stands}`).join('\n')
  const shots = idea.firstShots.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return [idea.title, '', idea.hook, '', idea.concept, figures ? `\n${figures}` : '', '', idea.resolution, '', idea.world, shots ? `\n${shots}` : ''].join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

/* ───────── The 2 questions of an analysis ─────────
   Question 1 takes the video apart. Question 2 reads that answer and writes the film maker's own ideas.
   Each answer has a size written into the question, far below what the model may write at most, so an answer is never cut off. */
const LANGUAGE = { de: 'German', en: 'English', es: 'Spanish' } as const
/**
 * An idea taken over into the first writing step fills every field of that step, not only one:
 * the film maker pressed "develop this idea" and should only have to press "write".
 * The fields are those of the writing template, recognised by what they ask for; a field nothing fits gets the whole idea.
 */
export function ideaFields(idea: Idea, fields: string[]): Record<string, string> {
  const whole = ideaText(idea)
  const figures = idea.figures.map((f) => `${f.name}: ${f.stands}`).join('\n')
  const rules: [RegExp, string][] = [
    [/\b(your idea|idea,|idee|tu idea)\b/i, whole],
    [/\b(seconds|minutes|sekunden|minuten|segundos|minutos|length|duration|dauer|duraci)/i, '30 seconds, vertical 9:16, for social media'],
    [/\b(renders|images|characters|assets|visuals|locations)\b/i, [figures && `Figures:\n${figures}`, idea.world && `Place and light: ${idea.world}`, 'Nothing is produced yet; everything is to be created.'].filter(Boolean).join('\n\n')],
    [/\b(cinematic|emotional|mysterious|energetic|mood|tone|stimmung)\b/i, ['Provocative and direct, punchline after punchline, made to stop the scroll.', idea.world].filter(Boolean).join(' ')],
    // What the film is about comes before the kind of film: both fields can name "interior" or "product".
    [/\b(building|resort|development|subject|thema)\b/i, [idea.title, idea.hook, idea.resolution].filter(Boolean).join('\n\n')],
    [/\b(architecture|interior|lifestyle|atmosphere)\b/i, 'Other: a short-form social video (reel) that makes 1 idea undeniable'],
  ]
  return Object.fromEntries(fields.map((f) => [f, rules.find(([r]) => r.test(f))?.[1] || whole]))
}

export type PromptInput = {
  title: string; liked: string; voice: string; language: keyof typeof LANGUAGE; duration: number; frames: number; from?: number | null; to?: number | null
  /** For a row from before the marked part was written down: about how many seconds of the file the frames show. */
  covers?: number | null
  /** The categories the film maker already uses, so a proposal can pick one of them. */
  categories?: string[]
}

export function breakdownPrompt(input: PromptInput & { transcript?: TranscriptLine[] }) {
  const heard = Boolean(input.transcript?.length)
  const system = `You are a senior director and editor who takes short videos apart for a film maker, the way a film school breakdown does: precise, concrete, tied to the exact second. The film maker admires this video and wants to learn its craft, never to rebuild it.

Go through the video and say what makes it work, as craft that can be carried to any subject. Name the shot, the gesture, the cut, the line, and the second it happens. A remark like "good pacing" is worthless; every point must be something a director could act on tomorrow.

Describe only what the frames show${heard ? ' and the transcript says' : ''}. Never identify a real person from their face or appearance. You may use a name only if the film maker's notes${heard ? ', the transcript' : ''} or text in the frames give it.

Answer in ${LANGUAGE[input.language]}. Plain everyday words. Be dense: no filler, nothing said twice. These sizes are hard limits:
- "summary": 3 to 5 sentences
- "hook": what exactly happens in the first seconds ("what") and why nobody scrolls on ("why"), 1 to 2 sentences each
- "whyItWorks": 6 to 8 points, 1 to 2 sentences each
- "structure": the 8 to 14 beats that carry the video, in order; "what" in 1 sentence, "job" in at most 12 words (raise a question, release tension, prove, reward, turn)
- "camera" (shot sizes, angles, movement), "figures" (who is on screen, what each stands for), "world" (place, palette, light), "captions" (text on screen: where, colour logic, how it moves with speech), "rhythm" (how often the picture changes, where it slows or speeds up): 2 to 4 sentences each
- "sound": ${heard ? 'tone, speed and pauses of the voices and how the spoken words carry the structure, 2 to 4 sentences' : 'you have no audio; say so in 1 sentence and do not guess'}
- "lines": ${heard ? 'the 3 to 6 short lines that carry the video, exactly as spoken, each with the second it starts and 1 sentence on why it lands' : 'only lines that are shown as text in the frames, otherwise an empty list'}
- "psychology": 4 to 6 named mechanisms that hold attention (open loop, contrast, pattern break, identification, payoff, social proof, and so on), "how" in 1 to 2 sentences
- "weak": 2 to 3 things that are weak or could be stronger, 1 sentence each
- "formula": the reusable building plan of this video in 5 to 8 steps, 1 sentence each, free of its subject
- "takeaways": 6 to 8 craft rules worth carrying over, 1 sentence each
- "categories": 2 to 3 names of at most 3 words under which the film maker could sort this video, by the kind of video it is (its format or device), not by its subject${input.categories?.length ? `; where one of the film maker's own categories fits, use it exactly as written: ${input.categories.map((c) => `"${c}"`).join(', ')}` : ''}
The whole answer stays under 1,800 words.

Every "at" is a number of seconds from the start of the video file, or null when a point belongs to no single moment. Answer with exactly 1 complete JSON object and nothing else, in this shape:
{"summary": string, "hook": {"what": string, "why": string, "at": number}, "whyItWorks": [{"point": string, "at": number|null}], "structure": [{"at": number, "what": string, "job": string}], "camera": string, "figures": string, "world": string, "captions": string, "rhythm": string, "sound": string, "lines": [{"at": number, "text": string, "why": string}], "psychology": [{"name": string, "how": string, "at": number|null}], "weak": string[], "formula": string[], "takeaways": [{"rule": string, "at": number|null}], "categories": string[]}`
  const from = input.from ?? 0, to = input.to ?? input.duration
  const marked = from > 0.2 || to < input.duration - 0.2
  const part = !marked && input.covers != null && input.covers < input.duration - 3 ? Math.round(input.covers) : null
  const cut = marked ? ` The film maker marked the film inside this file: it starts at second ${from} and ends at second ${Math.round(to * 10) / 10}. Everything outside is not part of it. Second ${from} is the opening; keep every "at" in the file's own seconds.`
    : part != null ? ` The frames show only the part of this file that is the film; the 1st frame is its opening. The times in the corners are the file's own seconds: keep every "at" in them${heard ? ', and leave out what the transcript says outside the times the frames show' : ''}.` : ''
  const spoken = heard ? `\n\nWhat is said in the video, with the second each line starts${input.transcript!.some((l) => l.speaker) ? ' and the speaker' : ''}:\n${input.transcript!.map((l) => `[${l.at ?? 0}s${l.speaker ? ` ${l.speaker}` : ''}] ${l.text}`).join('\n').slice(0, 60000)}` : ''
  const prompt = `The video is called "${input.title}", runs ${part != null ? `about ${part}` : Math.round(to - from)} seconds, and is shown as ${input.frames} still frames on contact sheets, in reading order, each with its time (minutes:seconds) in the corner.${cut}

What the film maker likes about it:
${input.liked || '(nothing said)'}${spoken}`
  return { system, prompt }
}

const groundText = (g: Ground) => `THE FILM MAKER'S BRAND (the only ground an idea may stand on):
${g.brand}${g.notes ? `\n\nFROM THE FILM MAKER'S KNOWLEDGE BASE (their own articles, documents and loose ideas; real material to build on):\n${g.notes}` : ''}`
const NOT_A_COPY = `The video is INSPIRATION, never a template to rebuild: a rebuilt video is only a worse copy. Never reuse the admired video's people, characters, designs, setting, jokes or wording, and never rebuild its whole format. Each idea borrows exactly 1 mechanism of its craft, a different one per idea, and is otherwise its own film.`
const ON_BRAND = `Every idea is about the film maker's own subject, as the brand and the knowledge base describe it: their thesis, their technology, their real cases, in their words. Keep every rule the brand sets for its videos. An idea that any other account could post unchanged is worthless. Never invent facts, numbers, customers or quotes about the brand; build on what is written there.`

/** Question 2a: 6 short pitches, 2 from each way of thinking in the round. Cheap to write, so there is something to throw away. */
export function pitchPrompt(input: PromptInput, breakdown: Breakdown, ground: Ground) {
  const system = `You pitch video ideas for a film maker, out of the craft of a video they admire. ${NOT_A_COPY}

${ON_BRAND}

Write exactly ${ground.minds.length * 2} pitches: 2 from each of these ways of thinking, and say which one in "mind" (its name exactly as given):
${ground.minds.map((m) => `- "${m.name}": ${m.principle}`).join('\n')}

Answer in ${LANGUAGE[input.language]}. Plain everyday words. Hard limits: "title" at most 8 words, "hook" 1 sentence on what is seen and heard in the first 2 seconds, "pitch" 2 to 3 sentences, "borrows" names the 1 mechanism taken from the breakdown. The whole answer stays under 600 words. Answer with exactly 1 complete JSON object and nothing else:
{"pitches": [{"mind": string, "title": string, "hook": string, "pitch": string, "borrows": string}]}`
  const prompt = `${groundText(ground)}

THE BREAKDOWN OF THE ADMIRED VIDEO "${input.title}":
${JSON.stringify(breakdown)}

What the film maker likes about it:
${input.liked || '(nothing said)'}${input.voice ? `\n\nFor this video the film maker adds:\n${input.voice}` : ''}`
  return { system, prompt }
}
export type Pitch = { mind: string; title: string; hook: string; pitch: string; borrows: string }
export function parsePitches(text: string): Pitch[] {
  const v = jsonIn(text), pitches = list<Pitch>(Array.isArray(v) ? v : rec(v).pitches, 12, (x) => { const o = rec(x), title = str(o.title, 120), pitch = str(o.pitch, SHORT); return title && pitch ? { mind: str(o.mind, 80), title, hook: str(o.hook, SHORT), pitch, borrows: str(o.borrows, SHORT) } : null })
  if (pitches.length === 0) throw new Error('pitches_empty')
  return pitches
}

/**
 * Question 2b: the judge and the writer. With pitches, the judge throws out what breaks the brand's rules or could be anyone's,
 * keeps the best 3 from different ways of thinking, and writes those out. Without pitches (that step failed) the 3 ideas are written directly.
 */
export function ideasPrompt(input: PromptInput, breakdown: Breakdown, ground: Ground, pitches: Pitch[] = []) {
  const picking = pitches.length > 0
  const system = `You turn the craft of an admired video into a film maker's own video ideas. ${NOT_A_COPY}

${ON_BRAND}

${picking ? `You are given ${pitches.length} pitches. First judge them hard: throw out every pitch that breaks a rule of the brand, that any other account could post unchanged, that is not clearly about the film maker's own subject, or that rebuilds the admired video. Keep the 3 strongest, each from a different way of thinking where possible, and write those 3 out. Improve them while you write; a kept pitch is a start, not a limit.` : `Write exactly 3 ideas, each from a different one of these ways of thinking:\n${ground.minds.map((m) => `- "${m.name}": ${m.principle}`).join('\n')}`}

Answer in ${LANGUAGE[input.language]}. Plain everyday words. Each idea is a small story with a resolution, not a list of tips. These sizes are hard limits:
- "mind": the way of thinking the idea comes from, its name exactly as given
- "title": at most 8 words
- "hook": what is seen and heard in the first 2 seconds, 1 to 2 sentences
- "concept": 4 to 6 sentences
- "figures": 2 to 4 figures; "stands" says in 1 short sentence which idea or force the figure stands for
- "resolution": 1 to 2 sentences
- "world": 1 sentence on place and light
- "firstShots": exactly 3 shots as they would be filmed, 1 sentence each
- "from": exactly 3 entries that show your working: "seen" names 1 concrete thing from the breakdown with its second in "at", "became" says what it turned into in this idea, 1 sentence each
Next to the ideas, "categories" holds 2 to 3 names of at most 3 words under which the film maker could sort the admired video, by the kind of video it is, not by its subject${input.categories?.length ? `; where one of the film maker's own categories fits, use it exactly as written: ${input.categories.map((c) => `"${c}"`).join(', ')}` : ''}.
The whole answer stays under 1,000 words. Answer with exactly 1 complete JSON object and nothing else, in this shape:
{"categories": string[], "ideas": [{"mind": string, "title": string, "hook": string, "concept": string, "figures": [{"name": string, "stands": string}], "resolution": string, "world": string, "firstShots": string[], "from": [{"seen": string, "at": number|null, "became": string}]}]}`
  const prompt = `${groundText(ground)}

THE BREAKDOWN OF THE ADMIRED VIDEO "${input.title}":
${JSON.stringify(breakdown)}

What the film maker likes about it:
${input.liked || '(nothing said)'}${input.voice ? `\n\nFor this video the film maker adds:\n${input.voice}` : ''}${picking ? `\n\nTHE PITCHES TO JUDGE:\n${pitches.map((p, i) => `${i + 1}. [${p.mind}] ${p.title}. ${p.hook} ${p.pitch} (borrows: ${p.borrows})`).join('\n')}` : ''}`
  return { system, prompt }
}
