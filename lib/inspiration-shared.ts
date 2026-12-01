import { z } from 'zod'

/** Limits of 1 inspiration: the browser cuts still frames onto contact sheets and puts them, and the video, straight into storage. */
export const SHEET_LIMIT = 8
export const SHEET_BYTES = 1400 * 1024
export const VIDEO_LIMIT = 500 * 1024 * 1024
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const
const short = z.string().trim().max(700)
const long = z.string().trim().max(3200)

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
/** What 1 analysis will roughly cost. An image costs 1 token per 28 by 28 pixels, at most 4784; the answer is between a short and the longest allowed one. */
export function estimateCost(sheets: { w: number; h: number }[], seconds: number, sound: boolean, prices: Prices = PRICES) {
  const images = sheets.reduce((n, s) => { const scale = Math.min(1, 2576 / Math.max(s.w, s.h)); return n + Math.min(4784, Math.ceil(s.w * scale / 28) * Math.ceil(s.h * scale / 28)) }, 0)
  const input = images + 2500 + (sound ? Math.round(seconds * 4) : 0)
  const usd = (out: number) => (input * prices.input + out * prices.output) / 1e6
  return { low: usd(6000), high: usd(16000), sound: sound ? seconds / 3600 * prices.soundHour : 0 }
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
const mark = z.unknown().transform(toSeconds)
/** A point with the place in the video it rests on. A bare sentence is read as a point without a place. */
const pointed = (key: string) => z.union([z.string().trim().max(700).transform((text) => ({ [key]: text, at: null as number | null })), z.object({ [key]: short, at: mark }).transform((o) => o as Record<string, unknown>)])
  .transform((o) => ({ text: String((o as Record<string, unknown>)[key] ?? ''), at: ((o as Record<string, unknown>).at ?? null) as number | null }))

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

const line = z.object({ at: mark, end: mark.optional(), speaker: z.string().trim().max(40).default(''), text: z.string().trim().max(1200) })
export type TranscriptLine = z.infer<typeof line>

/** What the analysis contains. Every list is capped so 1 runaway answer cannot bloat the page; older, shorter analyses still read. */
export const inspirationAnalysis = z.object({
  summary: long,
  hook: z.object({ what: short, why: short, at: mark }).optional(),
  whyItWorks: z.array(pointed('point')).min(1).max(12),
  structure: z.array(z.object({ at: mark, what: short, job: short.default('') })).max(30),
  camera: long.default(''),
  figures: long,
  world: long,
  captions: long,
  rhythm: long,
  sound: long.default(''),
  lines: z.array(z.object({ at: mark, text: z.string().trim().max(240), why: short })).max(8).default([]),
  psychology: z.array(z.object({ name: z.string().trim().max(80), how: short, at: mark })).max(8).default([]),
  weak: z.array(short).max(6).default([]),
  formula: z.array(short).max(10).default([]),
  takeaways: z.array(pointed('rule')).min(1).max(12),
  ideas: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    hook: short,
    concept: long,
    figures: z.array(z.object({ name: z.string().trim().max(80), stands: short })).max(8),
    resolution: short,
    world: short,
    /** How the idea came out of the video: what was seen there, and what it turned into here. */
    from: z.array(z.object({ seen: short, at: mark, became: short })).max(6).default([]),
    firstShots: z.array(short).max(5).default([]),
  })).min(1).max(5),
  video: z.boolean().optional(),
  range: z.tuple([z.number(), z.number()]).optional(),
  transcript: z.array(line).max(400).optional(),
})
export type InspirationAnalysis = z.infer<typeof inspirationAnalysis>

/** The model answers with 1 JSON object; anything around it (a code fence, a stray sentence) is dropped. */
export function parseAnalysis(text: string): InspirationAnalysis {
  const from = text.indexOf('{'), to = text.lastIndexOf('}')
  if (from < 0 || to <= from) throw new Error('analysis_not_json')
  return inspirationAnalysis.parse(JSON.parse(text.slice(from, to + 1)))
}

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
export function ideaText(idea: InspirationAnalysis['ideas'][number]) {
  const figures = idea.figures.map((f) => `- ${f.name}: ${f.stands}`).join('\n')
  const shots = idea.firstShots.map((s, i) => `${i + 1}. ${s}`).join('\n')
  return [idea.title, '', idea.hook, '', idea.concept, figures ? `\n${figures}` : '', '', idea.resolution, '', idea.world, shots ? `\n${shots}` : ''].join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const LANGUAGE = { de: 'German', en: 'English', es: 'Spanish' } as const
export function analysisPrompt(input: { title: string; liked: string; voice: string; language: keyof typeof LANGUAGE; duration: number; frames: number; transcript?: TranscriptLine[] ; from?: number; to?: number }) {
  const heard = input.transcript?.length
  const system = `You are a senior director and editor who takes short videos apart for a film maker, the way a film school breakdown does: precise, concrete, tied to the exact second. The film maker shares a video they admire. It is INSPIRATION, never a template to rebuild: a rebuilt video is only a worse copy. Your job has 2 halves.

HALF 1, the breakdown. Go through the video second by second and say what makes it work, as craft that can be carried to any subject. Be specific: name the shot, the gesture, the cut, the line, and give the second it happens. Generic remarks ("good pacing", "engaging visuals") are worthless; every point must be something a director could act on tomorrow. Cover:
- the hook: what exactly happens in the first seconds and why nobody scrolls on
- the structure: EVERY beat in order, with its second, what happens, and the job it does on the viewer (raise a question, release tension, prove, reward, turn)
- camera and framing: shot sizes, angles, movement, how framing follows meaning
- figures: who is on screen, how they differ, what each one stands for
- world and light: place, palette, light, depth, what holds it together
- text on screen: where it sits, size, colour logic, how it moves with speech
- rhythm: how often the picture changes, where it slows down, where it speeds up
- sound and voice: ${heard ? 'tone, speed, pauses, how the spoken words carry the structure' : 'you have no audio; say so in 1 sentence and do not guess'}
- ${heard ? 'the lines that carry the video: quote at most 6 short lines exactly as spoken, each with its second and why it lands' : 'key lines: leave empty unless text burned into the frames shows them'}
- psychology: the named mechanisms that hold attention (open loop, contrast, pattern break, identification, payoff, social proof, and so on), each with where it is used
- what is weak or could be stronger
- the formula: the reusable building plan of this video in 5 to 8 steps, subject-free

Describe only what the frames show${heard ? ' and the transcript says' : ''}. Never identify a real person from their face or appearance. You may use a name only if the film maker's notes${heard ? ', the transcript' : ''} or text in the frames give it.

HALF 2, the film maker's own work. Write 3 video ideas that carry over the CRAFT and nothing else. Every idea has its own figures, its own world, its own lines, and speaks in the film maker's voice about the film maker's subject. Never reuse the admired video's people, characters, designs, setting, jokes or wording. Each idea is a small story with a resolution, not a list of tips. For each idea show your working in "from": 3 to 5 entries, each naming 1 concrete thing seen in the video (with its second) and what exactly it became in this idea. Give the first 3 shots of each idea as they would be filmed.

Answer in ${LANGUAGE[input.language]}. Plain everyday words, no jargon without a half-sentence of explanation. Every "at" is a number of seconds from the start of the video, or null when a point belongs to no single moment. Be generous: at least 6 entries in "whyItWorks", at least 4 in "psychology", at least 6 in "takeaways", and long, concrete paragraphs. Answer with exactly 1 JSON object and nothing else, in this shape:
{"summary": string, "hook": {"what": string, "why": string, "at": number}, "whyItWorks": [{"point": string, "at": number|null}], "structure": [{"at": number, "what": string, "job": string}], "camera": string, "figures": string, "world": string, "captions": string, "rhythm": string, "sound": string, "lines": [{"at": number, "text": string, "why": string}], "psychology": [{"name": string, "how": string, "at": number|null}], "weak": string[], "formula": string[], "takeaways": [{"rule": string, "at": number|null}], "ideas": [{"title": string, "hook": string, "concept": string, "figures": [{"name": string, "stands": string}], "resolution": string, "world": string, "from": [{"seen": string, "at": number|null, "became": string}], "firstShots": string[]}]}`
  const spoken = heard ? `\n\nWhat is said in the video, with the second each line starts${input.transcript!.some((l) => l.speaker) ? ' and the speaker' : ''}:\n${input.transcript!.map((l) => `[${l.at ?? 0}s${l.speaker ? ` ${l.speaker}` : ''}] ${l.text}`).join('\n').slice(0, 60000)}` : ''
  const from = input.from ?? 0, to = input.to ?? input.duration
  const cut = from > 0.2 || to < input.duration - 0.2 ? ` The film maker marked the film inside this file: it starts at second ${from} and ends at second ${Math.round(to * 10) / 10}. Everything outside is not part of it. Second ${from} is the opening; keep every "at" in the file's own seconds.` : ''
  const prompt = `The video is called "${input.title}", runs ${Math.round(to - from)} seconds, and is shown as ${input.frames} still frames on contact sheets, in reading order, each with its time (minutes:seconds) in the corner.${cut}

What the film maker likes about it:
${input.liked || '(nothing said)'}

The film maker's own subject and voice, which every idea must serve:
${input.voice || '(nothing said: choose 3 clearly different subjects as examples and say in the summary that a subject is missing)'}${spoken}`
  return { system, prompt }
}
