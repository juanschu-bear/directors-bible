import 'server-only'
import { z } from 'zod'
import { AnthropicProvider } from '../ai/anthropic'
import type { AIProvider } from '../ai/provider'
import { loadBildplan, orderOfVariant, spotContext, type Bildplan } from './bildplan'
import { jsonOf, LANG_NAME, SPOT_SYSTEM } from './prompt'
import { boxSchema, filmToPlan, MAX_SPOTS, planStamp, readSpotAnswer, type ReadSpot, type Spot } from './spots-shared'
import type { CutPart, Lang } from './shared'

/** A picture of the marked moment, small: enough to see what the frame is around. */
const MAX_PICTURE = 90_000
const request = z.object({
  variantId: z.uuid(), lang: z.enum(['de', 'en', 'es']),
  spots: z.array(z.object({ at: z.number().min(0).max(36000), box: boxSchema.nullable(), text: z.string().trim().min(1).max(500), picture: z.string().max(MAX_PICTURE).regex(/^[A-Za-z0-9+/]+=*$/).nullable().catch(null) })).min(1).max(MAX_SPOTS),
})

const where = (b: Spot['box']) => {
  if (!b) return 'the whole picture'
  const pc = (n: number) => Math.round(n * 100)
  return `from ${pc(b.x)}% to ${pc(b.x + b.w)}% of the width (0 is left) and from ${pc(b.y)}% to ${pc(b.y + b.h)}% of the height (0 is the top)`
}

/** The video written down for the model: every sentence that plays, every picture over it, and what stands at each marked moment. */
export function spotPrompt(plan: Bildplan, spots: (Spot & { picture?: string | null })[], lang: Lang) {
  const s = (n: number) => n.toFixed(1)
  const keeps = plan.keeps.filter((k) => k.inCut).sort((a, b) => a.at - b.at)
  const out = plan.edits.filter((e) => e.kind === 'cut')
  let shown = 0
  return `User language: ${LANG_NAME[lang]}. Write every "cannot" in ${LANG_NAME[lang]}.

The video: "${plan.title.slice(0, 120)}", ${plan.format}, ${s(plan.duration)} s.${plan.about ? ` About: ${plan.about.slice(0, 300)}` : ''}
Music: ${plan.spots.music ? 'yes' : 'none'}. Captions: ${plan.spots.captions ? 'yes, burned in' : 'none'}. Title in the first seconds: ${plan.spots.title ? `"${plan.spots.title}"` : 'none'}.
People, left to right: ${plan.people.length ? plan.people.map((p, i) => `person ${i} at ${Math.round(p.x * 100)}% of the original picture`).join('; ') : 'not told apart (1 speaker)'}

Sentences that play (keep number, second it starts, words):
${keeps.map((k) => `${k.i} | ${s(k.at)} | "${k.text.slice(0, 220)}"${k.room ? ' | whole room shown' : k.person !== null ? ` | person ${k.person} shown` : ''}${k.z > 1 ? ` | ${k.z === 2 ? 'close' : 'medium'}` : ''}${k.word?.lines.length ? ` | word block: ${k.word.lines.map((l) => l.w).join(' / ')}` : ''}`).join('\n')}
${out.length ? `\nSentences taken out earlier (can come back):\n${out.map((e) => `${e.keep} | "${e.text.slice(0, 160)}"`).join('\n')}\n` : ''}
Pictures and graphics over the speaker (pic number, from, to, what):
${plan.rows.length ? plan.rows.map((r) => `${r.pic} | ${s(r.at)} | ${s(r.to)} | ${r.form}, ${r.idea || r.name || 'picture'}${r.graphic ? ` | graphic "${r.graphic.text}"` : ''} | other pictures: ${r.alts.length ? r.alts.map((a) => `${a.n} "${a.name || 'found clip'}"`).join(', ') : 'none'}`).join('\n') : 'none'}

Notes:
${spots.map((x, n) => {
    const k = [...keeps].reverse().find((y) => y.at <= x.at + 0.05) ?? keeps[0], pic = plan.rows.find((r) => x.at >= r.at - 0.1 && x.at < r.to + 0.1)
    return `n ${n}: at ${s(x.at)} s, marked: ${where(x.box)}. Playing there: sentence ${k?.i ?? 'none'}${pic ? `, picture ${pic.pic}` : ', no picture over the speaker'}.${x.picture ? ` Attached picture ${++shown} shows this moment with the mark drawn in.` : ''}\nThe user says: """${x.text.slice(0, 500)}"""`
  }).join('\n')}`
}

/** Reads the notes on a finished video as exact changes of its plan. Nothing is changed yet: the user sees them first. */
export async function readSpots(userId: string, input: unknown, provider: AIProvider = new AnthropicProvider()): Promise<{ stamp: string; notes: ReadSpot[] }> {
  const v = request.parse(input)
  const [plan, found] = await Promise.all([loadBildplan(userId, v.variantId), orderOfVariant(userId, v.variantId)])
  if (!plan || !found?.group?.cut) throw new Error('plan_missing')
  if (!plan.editable) throw new Error(plan.rendering ? 'order_rendering' : 'order_running')
  const cut = found.group.cut.plan, context = await spotContext(userId, found.order, found.group, found.out.style)
  // The plan may have been changed between the 2 reads above; numbers from one must not be used on the other.
  if (planStamp(cut) !== plan.spots.stamp) throw new Error('plan_changed')
  const film = (found.v.plan as { parts?: CutPart[] } | null)?.parts ?? [], now = found.group.parts
  const spots = v.spots.map((x) => ({ ...x, at: filmToPlan(x.at, film, now, (i) => cut.keep[i]?.clip) }))
  const result = await provider.stream({
    system: SPOT_SYSTEM, prompt: spotPrompt(plan, spots, v.lang), maxTokens: 2500,
    images: v.spots.flatMap((x) => (x.picture ? [{ base64: x.picture, mime: 'image/jpeg' as const }] : [])),
  }, () => {})
  let answer: unknown
  try { answer = jsonOf(result.text) } catch { throw new Error('model_answer_unreadable') }
  return { stamp: plan.spots.stamp, notes: readSpotAnswer(answer, v.spots.length, cut, context) }
}
