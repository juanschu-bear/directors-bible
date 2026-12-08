import type { AIProvider, AIRequest } from './ai/provider'
import type { Ground } from './knowledge-shared'
import { ANSWER_LIMIT, breakdownPrompt, ideasPrompt, packAnalysis, parseBreakdown, parseCategories, parseIdeas, parsePitches, pitchPrompt, type Pitch, readAnalysis, readBreakdown, readMeta, rescueBreakdown, rescueIdeas, type Breakdown, type Heard, type Idea, type InspirationMeta, type PromptInput, type TranscriptLine } from './inspiration-shared'

/** How long 1 run may take from the moment its request arrives. The request itself is cut off by the platform a little later, so a run always ends on its own terms. */
export const RUN_BUDGET_MS = 280_000
/** Listening may take this long at most. What is said carries most videos, so it gets a lot of room; after that the analysis goes on with the pictures alone. */
export const LISTEN_WITHIN_MS = 150_000
/** A question is only asked, or asked again, when this much time is left for its answer; less would be cut off before anything useful is written. */
export const QUESTION_NEEDS_MS = { breakdown: { first: 60_000, again: 70_000 }, pitches: { first: 70_000, again: 150_000 }, ideas: { first: 35_000, again: 45_000 } } as const
const AGAIN = '\n\nYour previous answer could not be used: it was too long or not complete JSON. Answer again with every text half as long, and make sure the JSON object is complete.'
/** Failures that lie in the answer itself. Asking again only helps here when the next answer is shorter. */
const ANSWER_PROBLEMS = new Set(['model_output_truncated', 'answer_not_json', 'breakdown_empty', 'ideas_empty', 'pitches_empty'])
const reason = (e: unknown) => (e instanceof Error ? e.message : 'unknown').slice(0, 80)

export type Usage = { input: number; output: number }
export type RunResult = {
  /** Nothing when even the breakdown could not be written. */
  breakdown: Breakdown | null
  ideas: Idea[]
  /** Why a part is missing, for the log. */
  failed: { part: 'breakdown' | 'ideas'; reason: string } | null
  /** Parts that were cut off and kept as far as they were written. */
  cut: ('breakdown' | 'ideas')[]
  model: string | null
  /** Everything that was spent, failed attempts included. */
  usage: Usage
}

/**
 * 1 question whose answer must be usable JSON.
 * A cut-off or broken answer is asked for once more, shorter, when there is time for it. If that fails too, or there is no time,
 * what the cut-off answer had already written is used. Only when nothing usable was written at all does the question fail.
 */
async function ask<T>(o: { provider: AIProvider; request: AIRequest; read: (text: string) => T; rescue: (text: string) => T | null; usage: Usage; left: () => number; needs: { first: number; again: number } }): Promise<{ value: T; model: string | null; cut: boolean }> {
  let kept: T | null = null, last: unknown = new Error('no_time'), shorter = false
  for (let attempt = 1; attempt <= 2; attempt++) {
    const left = o.left()
    if (left < (attempt === 1 ? o.needs.first : o.needs.again)) break
    let written = ''
    try {
      const r = await o.provider.stream({ ...o.request, ...(shorter ? { system: o.request.system + AGAIN } : {}), signal: AbortSignal.timeout(left) }, (text) => { written += text })
      o.usage.input += r.usage.input_tokens; o.usage.output += r.usage.output_tokens
      written = r.text
      return { value: o.read(r.text), model: r.model, cut: false }
    } catch (e) {
      const spent = (e as { usage?: { input_tokens?: number; output_tokens?: number } } | null)?.usage
      if (spent) { o.usage.input += spent.input_tokens ?? 0; o.usage.output += spent.output_tokens ?? 0 }
      last = e
      shorter = e instanceof Error && ANSWER_PROBLEMS.has(e.message)
      kept ??= o.rescue(written)
    }
  }
  if (kept !== null) return { value: kept, model: null, cut: true }
  throw last
}

/**
 * Takes 1 video apart and writes the film maker's ideas, as 2 separate questions.
 * The breakdown is handed over the moment it exists, so it is kept even if the ideas fail; with a breakdown given, only the ideas are written.
 * Nothing is started that can no longer finish before `until`: then the part is left for a later try instead of being cut off.
 */
export async function runAnalysis(o: {
  provider: AIProvider
  input: PromptInput
  images: NonNullable<AIRequest['images']>
  transcript?: TranscriptLine[]
  breakdown?: Breakdown | null
  onBreakdown?: (breakdown: Breakdown) => Promise<void>
  /** The brand and knowledge base the ideas are written from. Without it no ideas are written: an idea from nowhere is worth nothing. */
  ground?: Ground | null
  /** The moment by which the run must be through, in the clock's milliseconds. */
  until?: number
  now?: () => number
}): Promise<RunResult> {
  const now = o.now ?? Date.now, until = o.until ?? now() + RUN_BUDGET_MS, left = () => until - now()
  const usage: Usage = { input: 0, output: 0 }, cut: RunResult['cut'] = []
  let model: string | null = null, breakdown = o.breakdown ?? null
  if (!breakdown) {
    try {
      const a = await ask({ provider: o.provider, request: { ...breakdownPrompt({ ...o.input, transcript: o.transcript }), images: o.images, maxTokens: ANSWER_LIMIT.breakdown }, read: parseBreakdown, rescue: rescueBreakdown, usage, left, needs: QUESTION_NEEDS_MS.breakdown })
      breakdown = a.value; model = a.model
      if (a.cut) cut.push('breakdown')
    } catch (e) { return { breakdown: null, ideas: [], failed: { part: 'breakdown', reason: reason(e) }, cut, model, usage } }
    // Written down at once. If that fails, the run goes on: everything is written again at the end.
    await o.onBreakdown?.(breakdown).catch(() => undefined)
  }
  if (!o.ground) return { breakdown, ideas: [], failed: { part: 'ideas', reason: 'no_brand' }, cut, model, usage }
  // Pitches first, so the judge has something to throw away. If they fail, the ideas are written directly: never no ideas because of this step.
  let pitches: Pitch[] = []
  try { pitches = (await ask({ provider: o.provider, request: { ...pitchPrompt(o.input, breakdown, o.ground), maxTokens: ANSWER_LIMIT.pitches }, read: parsePitches, rescue: () => null, usage, left, needs: QUESTION_NEEDS_MS.pitches })).value } catch { /* written directly below */ }
  try {
    let proposed: string[] = []
    const b = await ask({ provider: o.provider, request: { ...ideasPrompt(o.input, breakdown, o.ground, pitches), maxTokens: ANSWER_LIMIT.ideas }, read: (text) => { proposed = parseCategories(text); return parseIdeas(text) }, rescue: rescueIdeas, usage, left, needs: QUESTION_NEEDS_MS.ideas })
    if (b.cut) cut.push('ideas')
    // A video taken apart before categories were proposed gets its proposals with its ideas.
    if (breakdown.categories.length === 0 && proposed.length) breakdown = { ...breakdown, categories: proposed }
    return { breakdown, ideas: b.value.slice(0, 3), failed: null, cut, model: b.model ?? model, usage }
  } catch (e) { return { breakdown, ideas: [], failed: { part: 'ideas', reason: reason(e) }, cut, model, usage } }
}

/* ───────── The run of 1 stored video ─────────
   Everything the run touches (the row, the stored pictures, the listening) is handed in, so the whole course of a run
   can be checked without a database or a network. */
export type RunRow = { id: string; title: string; liked: string; voice: string; language: string; duration: number | string; frames: number; analysis: unknown; input_tokens: number | null; output_tokens: number | null }
export type RowPatch = { status?: 'ready' | 'failed'; analysis?: ReturnType<typeof packAnalysis>; model?: string; input_tokens?: number; output_tokens?: number }
export type RunIO = {
  /** Takes the row for this run and writes down that it started. False when another request already has it. */
  take: (analysis: ReturnType<typeof packAnalysis>) => Promise<boolean>
  save: (patch: RowPatch) => Promise<void>
  /** The contact sheets as JPEG files. */
  sheets: () => Promise<Buffer[]>
  /** What is said in the stored film, or nothing when no voice account is connected. */
  listen: (withinMs: number) => Promise<TranscriptLine[] | null>
  /** The film maker's brand and knowledge base, or nothing while the brand is not written down. */
  ground: () => Promise<Ground | null>
  /** The categories the film maker already uses. */
  categories?: () => Promise<string[]>
}
export type RunStanding = { id: string; status: 'analysing' | 'ready' | 'failed'; heard: Heard | null; ideas: number; /** Why new ideas were not written. */ missing?: string }

/**
 * Runs what is still missing for 1 row: listening, the breakdown, the ideas. Every finished part is written down at once,
 * so nothing that was paid for is lost and a 2nd try picks up where the 1st one stopped.
 * `arrived` is when the request came in: the run plans its time from there and ends before the platform would cut it off.
 */
export async function runRow(o: { row: RunRow; io: RunIO; provider: AIProvider; arrived: number; /** Write the ideas anew although there are some. */ rewrite?: boolean; now?: () => number; log?: (line: string) => void }): Promise<RunStanding> {
  const { row, io } = o, now = o.now ?? Date.now, log = o.log ?? ((line: string) => console.error(line))
  const spent = { input: row.input_tokens ?? 0, output: row.output_tokens ?? 0 }, duration = Number(row.duration)
  let meta: InspirationMeta = { ...readMeta(row.analysis), startedAt: new Date(now()).toISOString() }
  const before = readAnalysis(row.analysis), known = before ? readBreakdown(row.analysis) : null
  // While new ideas are written, the ones that are there stay on the page; they are only replaced by new ones.
  const old = o.rewrite && before ? before.ideas : []
  const standing = (status: RunStanding['status'], ideas = 0): RunStanding => ({ id: row.id, status, heard: meta.heard, ideas })
  let taken = false
  try { taken = await io.take(packAnalysis(meta, known, old)) } catch (e) {
    log(`inspiration run failed ${reason(e)}`)
    await io.save({ status: 'failed' }).catch(() => undefined)
    return standing('failed')
  }
  if (!taken) return standing('analysing')
  try {
    const sheets = known ? [] : await io.sheets()
    if (!known && meta.listen && meta.video && meta.heard !== 'yes' && meta.heard !== 'no') {
      try {
        const lines = await io.listen(LISTEN_WITHIN_MS)
        // Without a voice account nothing is known about the sound; a later try listens once an account is connected.
        if (lines) {
          const [from, to] = meta.range ?? [0, duration]
          const transcript = lines.filter((l) => (l.at ?? 0) >= from - 0.5 && (l.at ?? 0) <= to)
          meta = { ...meta, transcript, heard: transcript.length ? 'yes' : 'no' }
        }
      } catch (e) {
        meta = { ...meta, heard: 'failed' }
        log(`inspiration transcript failed ${reason(e)}`)
      }
      // The transcript is paid for; it is written down before the model is asked.
      await io.save({ analysis: packAnalysis(meta, null, []) }).catch(() => undefined)
    }
    const result = await runAnalysis({
      provider: o.provider,
      input: {
        title: row.title, liked: row.liked, voice: row.voice, language: row.language === 'en' || row.language === 'es' ? row.language : 'de', duration, frames: row.frames, from: meta.range?.[0], to: meta.range?.[1],
        // A row from before the marked part was written down: about 1 frame was taken per second, so the frames tell how long that part is.
        covers: !meta.range && row.frames > 15 && row.frames < 96 && duration > row.frames + 3 ? row.frames : null,
        categories: await io.categories?.().catch(() => []) ?? [],
      },
      images: sheets.map((b) => ({ base64: b.toString('base64'), mime: 'image/jpeg' as const })),
      transcript: meta.transcript.length ? meta.transcript : undefined,
      breakdown: known,
      // The breakdown is on the page while the ideas are still being written.
      onBreakdown: (b) => io.save({ analysis: packAnalysis(meta, b, []) }),
      ground: await io.ground().catch(() => null),
      until: o.arrived + RUN_BUDGET_MS,
      now,
    })
    if (result.failed) log(`inspiration ${result.failed.part} failed ${result.failed.reason}`)
    if (result.cut.length) log(`inspiration answer cut off, kept as far as written: ${result.cut.join(' ')}`)
    const tokens = { input_tokens: spent.input + result.usage.input, output_tokens: spent.output + result.usage.output, ...(result.model ? { model: result.model } : {}) }
    if (!result.breakdown) { await io.save({ status: 'failed', analysis: packAnalysis(meta, null, []), ...tokens }); return standing('failed') }
    const ideas = result.ideas.length ? result.ideas : old
    await io.save({ status: 'ready', analysis: packAnalysis(meta, result.breakdown, ideas), ...tokens })
    return { ...standing('ready', ideas.length), ...(result.failed ? { missing: result.failed.reason } : {}) }
  } catch (e) {
    log(`inspiration run failed ${reason(e)}`)
    // Whatever was written down before stays; only the state changes.
    await io.save({ status: 'failed' }).catch(() => undefined)
    return standing('failed')
  }
}
