import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { runMediaScript } from '../media-compute'
import { FORMATS } from '../series/plan'
import { angleReady, angleStatus, cancelAngle, submitAngle } from '../higgsfield'
import { z } from 'zod'
import { AnthropicProvider } from '../ai/anthropic'
import { anglePrice, anglePrompt, angleQuote, angleSpan, angleViewIds, partsWithAngle, viewsFor, type AngleLength, type AngleLook } from './angle-plan'
import { ANGLE_SYSTEM, jsonOf } from './prompt'
import { cutClipsOf } from './run'
import { angleScript } from './angle-script'
import { changeOrder, keyOf, orderOfVariant, queueAgain, rebuildVideo, type OrderRow } from './bildplan'
import type { Keep } from './shared'
import { without } from './pictures'

/**
 * A new camera angle for 1 sentence: the stretch of the sentence is cut out of its clip (framed on the person who speaks), the angle
 * service films it again from directions that were never filmed, and the result comes back as 1 more clip of the video that lies over
 * the sentence while the voice goes on. Every angle is a row of its own, with what it cost and how it went, so nothing is paid twice
 * and the plan can show what came together. The video is cut again once the last angle of it is back.
 */
const db = () => adminClient() as unknown as SupabaseClient

export type AngleJobRow = {
  id: string; user_id: string; order_id: string; group_key: string; keep: number; status: 'queued' | 'cutting' | 'making' | 'done' | 'failed'
  request_id: string | null; seconds: number; usd: number; from_s: number; input_path: string | null; output_path: string | null
  preview_path: string | null; width: number | null; height: number | null; duration: number | null; lag: number | null; error: string | null; created_at: string
  length: AngleLength; prompt: string | null; frames: string[] | null
}

async function momentOf(userId: string, variantId: string, keep: number) {
  const found = await orderOfVariant(userId, variantId)
  const g = found?.group
  if (!found || !g?.cut) throw new Error('plan_missing')
  const k = g.cut.plan.keep[keep]
  if (!k) throw new Error('sentence_missing')
  const clipId = g.cut.all[k.clip]
  if (!clipId || clipId.startsWith('x:')) throw new Error('sentence_missing')
  const { data: c } = await db().from('source_clips').select('id,duration,width,height,file_path').eq('id', clipId).eq('user_id', userId).maybeSingle()
  if (!c) throw new Error('clip_missing')
  const { cutClips } = await cutClipsOf(userId, g.cut, g.extras ?? {})
  const parts = partsWithAngle(g.cut.plan, cutClips, keep, { pauses: found.order.spec.pauses, zoom: found.order.spec.zoom, broll: true, maxS: g.cut.limit })
  return { found, g, k, clip: c as { id: string; duration: number; width: number; height: number; file_path: string }, parts }
}

async function sentenceOf(userId: string, variantId: string, keep: number, length: AngleLength = 'full') {
  const m = await momentOf(userId, variantId, keep)
  const span = angleSpan(m.parts, keep, Number(m.clip.duration), length)
  if (!span) throw new Error('sentence_not_in_video')
  return { ...m, span }
}

/** What a new angle for this sentence costs: its first 3 seconds, and all of it when it is longer. Nothing is made yet. */
export async function quoteAngle(userId: string, variantId: string, keep: number) {
  if (!angleReady()) throw new Error('angle_not_set_up')
  const { parts, clip } = await momentOf(userId, variantId, keep)
  const q = angleQuote(parts, keep, Number(clip.duration))
  if (!q) throw new Error('sentence_not_in_video')
  return q
}

/** Starts 1 angle at the price that was shown: its row, the sentence marked as being made. The workflow does the rest. */
export async function startAngle(userId: string, variantId: string, keep: number, length: AngleLength, usd: number): Promise<string> {
  if (!angleReady()) throw new Error('angle_not_set_up')
  const { found, g, k, span } = await sentenceOf(userId, variantId, keep, length)
  const price = anglePrice(span.seconds)
  if (Math.abs(price.usd - usd) > 0.001) throw new Error('price_changed')
  if (k.angleJob) throw new Error('angle_running')
  if (found.order.status === 'running') throw new Error('order_running')
  const key = keyOf(g)
  const { data: row, error } = await db().from('angle_jobs').insert({ user_id: userId, order_id: found.order.id, group_key: key, keep, status: 'queued', seconds: price.seconds, usd: price.usd, from_s: span.from, length }).select('id').single()
  if (error) throw error
  const id = String(row.id)
  try {
    await changeOrder(userId, found.order.id, async (o) => {
      const gi = o.plan?.groups.findIndex((x) => keyOf(x) === key) ?? -1
      const cut = gi >= 0 ? o.plan!.groups[gi].cut : undefined
      if (!cut?.plan.keep[keep]) throw new Error('sentence_missing')
      if (cut.plan.keep[keep].angleJob) throw new Error('angle_running')
      return withKeep(o, gi, keep, (x) => ({ ...x, angleJob: id }))
    })
  } catch (e) {
    await db().from('angle_jobs').update({ status: 'failed', error: 'not_started' }).eq('id', id)
    throw e
  }
  return id
}

function withKeep(o: OrderRow, gi: number, keep: number, fn: (k: Keep) => Keep): Partial<OrderRow> {
  const g = o.plan!.groups[gi]
  const plan = { ...g.cut!.plan, keep: g.cut!.plan.keep.map((x, i) => (i === keep ? fn(x) : x)) }
  const groups = o.plan!.groups.map((x, i) => (i === gi ? { ...x, cut: { ...g.cut!, plan } } : x))
  return { plan: { ...o.plan!, groups } }
}

async function jobOf(id: string) {
  const { data, error } = await db().from('angle_jobs').select('*').eq('id', id).single()
  if (error) throw error
  return data as AngleJobRow
}
async function orderOf(id: string) {
  const { data, error } = await db().from('orders').select('id,user_id,project_id,status,lang,spec,plan,outputs,updated_at').eq('id', id).single()
  if (error) throw error
  return data as OrderRow
}
const setJob = async (id: string, patch: Partial<AngleJobRow>) => { const { error } = await db().from('angle_jobs').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id); if (error) throw error }
const signedUrl = async (path: string, seconds: number) => { const s = await db().storage.from(MEDIA_BUCKET).createSignedUrl(path, seconds); if (s.error) throw s.error; return s.data.signedUrl }
const uploadUrl = async (path: string) => { const s = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true }); if (s.error) throw s.error; return s.data.signedUrl }

/** Step 1: the stretch of the sentence out of its clip, framed on the speaker where the clip is wider than the narrowest version. */
export async function cutAngleInput(id: string) {
  const j = await jobOf(id)
  if (j.input_path) return
  const o = await orderOf(j.order_id)
  const g = o.plan?.groups.find((x) => keyOf(x) === j.group_key)
  const k = g?.cut?.plan.keep[j.keep]
  const clipId = k ? g!.cut!.all[k.clip] : undefined
  if (!clipId) throw new Error('sentence_missing')
  const { data: c } = await db().from('source_clips').select('file_path,width,height').eq('id', clipId).eq('user_id', j.user_id).single()
  if (!c) throw new Error('clip_missing')
  const narrowest = Math.min(...o.spec.formats.map((f) => FORMATS[f].width / FORMATS[f].height))
  const wide = Number(c.width) / Math.max(1, Number(c.height)) > narrowest + 0.1
  const path = `${j.user_id}/angles/${id}/in.mp4`, pic = `${j.user_id}/angles/${id}/in.jpg`
  await setJob(id, { status: 'cutting' })
  const r = JSON.parse((await runMediaScript(angleScript, {
    mode: 'cut', url: await signedUrl(String(c.file_path), 3600), from: Number(j.from_s), seconds: j.seconds,
    aspect: wide && k!.x !== undefined && !k!.room ? narrowest : null, x: k!.x ?? 0.5, upload: await uploadUrl(path), thumbUpload: await uploadUrl(pic),
  }, { timeout: 300000 })).toString()) as { width: number; height: number; duration: number }
  if (!r.width || r.duration < 2.5) throw new Error('cut_failed')
  await setJob(id, { input_path: path })
}

const lookSchema = z.object({ who: z.string().max(120).optional(), place: z.string().max(120).optional(), outdoor: z.boolean().optional(), views: z.array(z.enum(angleViewIds as [string, ...string[]])).max(6).optional() })

/**
 * Step 1b: the director looks at the moment and writes the camera moves for it: who speaks and where, and positions that suit the place
 * (outside a drone or a wide shot, in a small room close views). If the look fails, the angle still goes with the usual positions.
 */
export async function lookAngleJob(id: string) {
  const j = await jobOf(id)
  if (j.prompt) return
  let look: AngleLook = {}
  try {
    const f = await db().storage.from(MEDIA_BUCKET).download(`${j.user_id}/angles/${id}/in.jpg`)
    if (!f.error) {
      const base64 = Buffer.from(await f.data.arrayBuffer()).toString('base64')
      const result = await new AnthropicProvider().stream({ system: ANGLE_SYSTEM, prompt: `Camera positions to plan: ${viewsFor(j.seconds)}.`, images: [{ base64, mime: 'image/jpeg' }], maxTokens: 400 }, () => {})
      const read = lookSchema.safeParse(jsonOf(result.text))
      if (read.success) look = read.data as AngleLook
    }
  } catch { /* the usual positions */ }
  await setJob(id, { prompt: anglePrompt(j.seconds, look) })
}

/** Step 2: the paid request. Its key is the row, so a repeated step never pays twice. */
export async function submitAngleJob(id: string) {
  const j = await jobOf(id)
  if (j.request_id) return
  if (!j.input_path) throw new Error('input_missing')
  // The service may fetch the clip only when its turn comes, so the link lives for a day.
  const requestId = await submitAngle({ prompt: j.prompt ?? anglePrompt(j.seconds), videoUrl: await signedUrl(j.input_path, 86400), seconds: j.seconds, key: id })
  await setJob(id, { request_id: requestId, status: 'making' })
}

/** Step 3, asked again and again: is the angle done? */
export async function pollAngleJob(id: string): Promise<'wait' | 'done' | 'failed'> {
  const j = await jobOf(id)
  if (!j.request_id) return 'failed'
  const s = await angleStatus(j.request_id)
  if (s.state === 'failed') await setJob(id, { status: 'failed', error: s.error ?? 'failed' })
  return s.state
}

/** Step 4: the finished angle into our storage, with a picture of it and its lag behind the voice. */
export async function takeAngleJob(id: string) {
  const j = await jobOf(id)
  if (j.status === 'done' && j.output_path) return
  const s = await angleStatus(j.request_id!)
  if (s.state !== 'done' || !s.url) throw new Error('angle_not_done')
  const out = `${j.user_id}/angles/${id}/out.mp4`, pic = `${j.user_id}/angles/${id}/out.jpg`
  const frames = [0, 1, 2, 3].map((i) => `${j.user_id}/angles/${id}/f${i}.jpg`)
  const r = JSON.parse((await runMediaScript(angleScript, {
    mode: 'take', output: s.url, input: await signedUrl(j.input_path!, 3600), upload: await uploadUrl(out), thumbUpload: await uploadUrl(pic),
    frameUploads: await Promise.all(frames.map(uploadUrl)),
  }, { timeout: 300000 })).toString()) as { width: number; height: number; duration: number; sync: { lag: number } }
  await setJob(id, { status: 'done', output_path: out, preview_path: pic, frames, width: r.width, height: r.height, duration: r.duration, lag: r.sync.lag })
}

export async function failAngleJob(id: string, error: string) {
  const j = await jobOf(id)
  if (j.status === 'done') return
  if (error === 'timed_out' && j.request_id) await cancelAngle(j.request_id)
  if (j.status !== 'failed') await setJob(id, { status: 'failed', error: error.slice(0, 180) })
}

/**
 * Step 5: the angle into the plan as 1 more clip over its sentence, or (when it failed) the sentence as it was. When no other angle of
 * this video is still being made, its versions are queued to be cut again; the workflow cuts them.
 */
export async function attachAngleJob(id: string): Promise<{ orderId: string; indexes: number[] }> {
  const j = await jobOf(id)
  const ok = j.status === 'done' && !!j.output_path
  const seen = { variantId: null as string | null }
  await changeOrder(j.user_id, j.order_id, async (o) => {
    const gi = o.plan?.groups.findIndex((x) => keyOf(x) === j.group_key) ?? -1
    const g = gi >= 0 ? o.plan!.groups[gi] : null
    const k = g?.cut?.plan.keep[j.keep]
    if (!g?.cut || !k) return null
    seen.variantId = o.outputs.find((x) => keyOf(x) === j.group_key && x.variantId)?.variantId ?? null
    const rest = without(k, 'angleJob')
    if (!ok) return k.angleJob === id ? withKeep(o, gi, j.keep, () => rest) : null
    const cid = `x:angle-${id}`
    const all = g.cut.all.includes(cid) ? g.cut.all : [...g.cut.all, cid]
    const extras = { ...(g.extras ?? {}), [cid]: { path: j.output_path!, preview: j.preview_path, width: Number(j.width), height: Number(j.height), duration: Number(j.duration), name: 'angle', credit: { name: '', url: '' } } }
    const keep = { ...rest, angle: { clip: all.indexOf(cid), from: Number(j.from_s), lag: Number(j.lag ?? 0.13) } }
    return rebuildVideo(j.user_id, o, gi, { ...g.cut.plan, keep: g.cut.plan.keep.map((x, i) => (i === j.keep ? keep : x)) }, extras, all)
  })
  const o = await orderOf(j.order_id)
  const g = o.plan?.groups.find((x) => keyOf(x) === j.group_key)
  const waiting = g?.cut?.plan.keep.some((k) => !!k.angleJob)
  const changed = o.outputs.some((x) => keyOf(x) === j.group_key && x.changed)
  if (!ok || waiting || !changed || !seen.variantId || o.status === 'running') return { orderId: j.order_id, indexes: [] }
  try { return await queueAgain(j.user_id, seen.variantId) } catch { return { orderId: j.order_id, indexes: [] } }
}

/** The angles of 1 video, newest first, for the plan. */
export async function anglesOf(orderId: string, groupKey: string) {
  const { data } = await db().from('angle_jobs').select('id,keep,status,usd,error,preview_path,output_path,frames,length,seconds,created_at').eq('order_id', orderId).eq('group_key', groupKey).order('created_at', { ascending: false }).limit(200)
  return (data ?? []) as Pick<AngleJobRow, 'id' | 'keep' | 'status' | 'usd' | 'error' | 'preview_path' | 'output_path' | 'frames' | 'length' | 'seconds' | 'created_at'>[]
}
