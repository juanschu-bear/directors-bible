import { z } from 'zod'

/** Limits of 1 inspiration request: the browser sends contact sheets of still frames, never the video. */
export const SHEET_LIMIT = 4
export const SHEET_BYTES = 900 * 1024
const short = z.string().trim().max(600)
const long = z.string().trim().max(2400)

export const inspirationRequest = z.object({
  projectId: z.uuid(),
  title: z.string().trim().min(1).max(160),
  liked: z.string().trim().max(2000).default(''),
  voice: z.string().trim().max(4000).default(''),
  language: z.enum(['de', 'en', 'es']),
  duration: z.number().positive().max(3600),
  frames: z.number().int().positive().max(120),
  /** JPEG contact sheets as base64, frames in reading order with their time burned in. */
  sheets: z.array(z.string().regex(/^[A-Za-z0-9+/]+=*$/).max(Math.ceil(SHEET_BYTES * 4 / 3) + 4)).min(1).max(SHEET_LIMIT),
}).strict()

/** What the analysis must contain. Lists are capped so 1 runaway answer cannot bloat the page. */
export const inspirationAnalysis = z.object({
  summary: long,
  whyItWorks: z.array(short).min(1).max(8),
  structure: z.array(z.object({ at: z.string().trim().max(40), what: short })).max(14),
  figures: long,
  world: long,
  captions: long,
  rhythm: long,
  takeaways: z.array(short).min(1).max(8),
  ideas: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    hook: short,
    concept: long,
    figures: z.array(z.object({ name: z.string().trim().max(80), stands: short })).max(8),
    resolution: short,
    world: short,
  })).min(1).max(5),
})
export type InspirationAnalysis = z.infer<typeof inspirationAnalysis>

/** The model answers with 1 JSON object; anything around it (a code fence, a stray sentence) is dropped. */
export function parseAnalysis(text: string): InspirationAnalysis {
  const from = text.indexOf('{'), to = text.lastIndexOf('}')
  if (from < 0 || to <= from) throw new Error('analysis_not_json')
  return inspirationAnalysis.parse(JSON.parse(text.slice(from, to + 1)))
}

/** 1 idea as the text that goes into the first writing step. */
export function ideaText(idea: InspirationAnalysis['ideas'][number]) {
  const figures = idea.figures.map((f) => `- ${f.name}: ${f.stands}`).join('\n')
  return [idea.title, '', idea.hook, '', idea.concept, figures ? `\n${figures}` : '', '', idea.resolution, '', idea.world].join('\n').replace(/\n{3,}/g, '\n\n').trim()
}

const LANGUAGE = { de: 'German', en: 'English', es: 'Spanish' } as const
export function analysisPrompt(input: { title: string; liked: string; voice: string; language: keyof typeof LANGUAGE; duration: number; frames: number }) {
  const system = `You study short videos for a film maker. The film maker shares a video they admire. It is INSPIRATION, never a template to rebuild: a rebuilt video is only a worse copy. Your job has 2 halves.

Half 1, take the video apart: say what makes it work, in terms of craft that can be carried to any subject (the idea behind it, how the story is built and resolved, how figures and world are used, how text on screen behaves, the rhythm). Describe only what the frames show. If something cannot be seen in still frames (music, voice, exact cuts), say so instead of guessing. Do not name or guess the identity of any real person in the frames.

Half 2, turn it into the film maker's own work: write video ideas that carry over the CRAFT and nothing else. Every idea has its own figures, its own world, its own lines, and speaks in the film maker's voice about the film maker's subject. Never reuse the admired video's characters, designs, setting, jokes or wording. Each idea must be a small story with a resolution, not a list of tips.

Answer in ${LANGUAGE[input.language]}. Plain everyday words, no jargon. Answer with exactly 1 JSON object and nothing else, in this shape:
{"summary": string, "whyItWorks": string[], "structure": [{"at": string, "what": string}], "figures": string, "world": string, "captions": string, "rhythm": string, "takeaways": string[], "ideas": [{"title": string, "hook": string, "concept": string, "figures": [{"name": string, "stands": string}], "resolution": string, "world": string}]}
"structure" lists the beats in order with a rough time. "takeaways" are the craft rules worth carrying over. "ideas" holds exactly 3 ideas; in each, "hook" is the first 2 seconds, "figures[].stands" says which idea or force the figure stands for.`
  const prompt = `The video is called "${input.title}", runs ${Math.round(input.duration)} seconds, and is shown as ${input.frames} still frames on contact sheets, in reading order, each with its time in the corner.

What the film maker likes about it:
${input.liked || '(nothing said)'}

The film maker's own subject and voice, which every idea must serve:
${input.voice || '(nothing said: keep the ideas open and say in the summary that a subject is missing)'}`
  return { system, prompt }
}
