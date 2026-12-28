'use server'

import { revalidatePath } from 'next/cache'
import { start } from 'workflow/api'
import { z } from 'zod'
import { requireUser } from '@/lib/auth'
import { changeBySpots, changeKeep, changePicture, gapOf, keyOf, markJob, queueAgain } from '@/lib/orders/bildplan'
import { attachAngleJob, failAngleJob, quoteAngle, startAngle } from '@/lib/orders/angles'
import { gapPrompt, ZOOMS, type KeepChange, type PictureChange } from '@/lib/orders/pictures'
import { quoteGeneration, startGeneration } from '@/lib/production-actions'
import { PICTURE_FORMS } from '@/lib/orders/shared'
import { MAX_SPOTS, spotChangeSchema, type SpotChange } from '@/lib/orders/spots-shared'
import { makeAngle, rerenderOrder } from '@/workflows/order'

export type PlanResult = { ok: true } | { ok: false; code: string }
const done = () => revalidatePath('/[lang]/gallery', 'layout')
const codeOf = (e: unknown) => (e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : 'failed')
const changeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('alt'), n: z.number().int().min(0).max(5) }),
  z.object({ kind: z.literal('form'), form: z.enum(PICTURE_FORMS) }),
  z.object({ kind: z.literal('graphic') }),
  z.object({ kind: z.literal('remove') }),
])

const keepSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('person'), x: z.number().min(0).max(1) }),
  z.object({ kind: z.literal('room') }),
  z.object({ kind: z.literal('zoom'), z: z.union([z.literal(ZOOMS[0]), z.literal(ZOOMS[1]), z.literal(ZOOMS[2])]) }),
  z.object({ kind: z.literal('angle'), on: z.boolean() }),
  z.object({ kind: z.literal('lips'), dir: z.enum(['early', 'late']) }),
  z.object({ kind: z.literal('words'), lines: z.array(z.object({ w: z.string().max(40), main: z.boolean().optional() })).max(5) }),
])
const keepIndex = z.number().int().min(0).max(399)

/** Frames 1 sentence differently. The video is cut again only on "Neu rendern". */
export async function changeKeepAction(variantId: string, keep: number, change: KeepChange): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    await changeKeep(userId, z.uuid().parse(variantId), keepIndex.parse(keep), keepSchema.parse(change))
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

type Price = { seconds: number; usd: number }
/** What several cameras for 1 sentence cost: its first 3 seconds, and the whole sentence when it is longer. Nothing is made yet. */
export async function quoteAngleAction(variantId: string, keep: number): Promise<{ ok: true; short: Price; full: Price | null; whole: boolean } | { ok: false; code: string }> {
  try {
    const { userId } = await requireUser()
    const q = await quoteAngle(userId, z.uuid().parse(variantId), keepIndex.parse(keep))
    return { ok: true, ...q }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

/** Makes the new angle at the price that was shown. When it is back (and no other angle of the video still runs), the video is cut again. */
export async function generateAngleAction(variantId: string, keep: number, length: 'short' | 'full', usd: number): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    const id = await startAngle(userId, z.uuid().parse(variantId), keepIndex.parse(keep), z.enum(['short', 'full']).parse(length), z.number().nonnegative().max(50).parse(usd))
    // Nothing is paid before the workflow runs; if it cannot start, the sentence is freed again.
    try { await start(makeAngle, [id]) } catch (e) { await failAngleJob(id, 'not_started'); await attachAngleJob(id); throw e }
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

/** Swaps a picture, changes how it sits, turns it into its graphic or takes it out. The video is cut again only on "Neu rendern". */
export async function changePictureAction(variantId: string, pic: number, change: PictureChange): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    await changePicture(userId, z.uuid().parse(variantId), z.number().int().min(0).max(40).parse(pic), changeSchema.parse(change))
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

const spotChanges = z.array(spotChangeSchema).min(1).max(MAX_SPOTS * 12)
/** The notes on places of the video, as the director understood them, go into the plan all at once, and the video is cut again. */
export async function cutSpotsAction(variantId: string, stamp: string, changes: SpotChange[]): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    await changeBySpots(userId, z.uuid().parse(variantId), z.string().min(1).max(20).parse(stamp), spotChanges.parse(changes))
  } catch (e) { return { ok: false, code: codeOf(e) } }
  return cutAgain(variantId)
}
/** Takes back 1 thing a note changed: a sentence comes back, the music goes back to normal, a word is spelled as heard, the title as it was. */
export async function undoSpotAction(variantId: string, change: SpotChange): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    await changeBySpots(userId, z.uuid().parse(variantId), null, [spotChangeSchema.parse(change)])
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

/** Cuts every version of this video again, with its pictures as they are now. */
export async function cutAgain(variantId: string): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    const { orderId, indexes } = await queueAgain(userId, z.uuid().parse(variantId))
    if (indexes.length) await start(rerenderOrder, [orderId, indexes, null])
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

/** What a generated clip for a gap costs. Nothing is generated yet; the job waits for the click with this price. */
export async function quoteGap(variantId: string, pic: number): Promise<{ ok: true; jobId: string; credits: number; priceKnown: boolean } | { ok: false; code: string }> {
  try {
    const { userId, supabase } = await requireUser()
    const { found, b } = await gapOf(userId, z.uuid().parse(variantId), z.number().int().min(0).max(40).parse(pic))
    const format = found.out.format
    // The clip model under the exact name the model list keeps for it (it has been written "magi-2" and "Magi-2").
    const { data: magi } = await supabase.from('model_catalog').select('id').ilike('id', 'magi-2').limit(1)
    const model = magi?.[0]?.id ?? 'magi-2'
    const job = await quoteGeneration({
      projectId: found.order.project_id, orderId: found.order.id, orderPicture: `${keyOf(found.out)}#${pic}`.slice(0, 200),
      model, prompt: gapPrompt(b, format === '9:16'), resolution: '1080p', aspectRatio: format, duration: 4,
    })
    return { ok: true, jobId: String(job.id), credits: Number(job.maximumCredits), priceKnown: !!job.priceKnown }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}

/** Generates the clip for a gap at the price that was shown, then cuts the video again with it. */
export async function generateGap(variantId: string, pic: number, jobId: string, credits: number): Promise<PlanResult> {
  try {
    const { userId } = await requireUser()
    const id = z.uuid().parse(variantId), p = z.number().int().min(0).max(40).parse(pic)
    const { found } = await gapOf(userId, id, p)
    await startGeneration(z.uuid().parse(jobId), z.number().nonnegative().parse(credits))
    await markJob(userId, found.order.id, found.gi, p, jobId)
    const { indexes } = await queueAgain(userId, id)
    await start(rerenderOrder, [found.order.id, indexes, { id: jobId, pic: p, key: keyOf(found.out) }])
    done()
    return { ok: true }
  } catch (e) { return { ok: false, code: codeOf(e) } }
}
