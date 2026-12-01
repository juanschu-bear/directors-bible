import 'server-only'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { getProjectId } from './projects'
import { MEDIA_BUCKET } from './media'
import { AnthropicProvider } from './ai/anthropic'
import type { AIProvider } from './ai/provider'
import type { Json } from './supabase/database.types'
import { accountClient } from './elevenlabs/account'
import { actualCost, PRICES, type Prices, analysisPrompt, inspirationAnalysis, inspirationRequest, parseAnalysis, SHEET_BYTES, slotRequest, transcriptLines, type InspirationAnalysis, type TranscriptLine } from './inspiration-shared'

const sheetPath = (userId: string, id: string, i: number) => `${userId}/inspiration-${id}-${i + 1}.jpg`
const videoPath = (userId: string, id: string) => `${userId}/inspiration-${id}-video`

async function ownProject(userId: string, projectId: string) {
  const { data, error } = await adminClient().from('projects').select('id').eq('id', projectId).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('not_found')
}

/** The price list, changeable per deployment when the model or a provider's price changes. */
export function prices(): Prices {
  const n = (v: string | undefined, d: number) => { const x = Number(v); return v && Number.isFinite(x) && x >= 0 ? x : d }
  return { input: n(process.env.AI_PRICE_INPUT_USD, PRICES.input), output: n(process.env.AI_PRICE_OUTPUT_USD, PRICES.output), soundHour: n(process.env.SOUND_PRICE_HOUR_USD, PRICES.soundHour) }
}

/** Whether a voice account is connected, so the sound of a video can be listened to. */
export async function canListen() {
  const { userId } = await requireUser()
  const { data } = await adminClient().from('elevenlabs_connections').select('user_id').eq('user_id', userId).maybeSingle()
  return Boolean(data)
}

/** Step 1: a place in storage for the contact sheets and, if wanted, the video. The browser uploads there directly. */
export async function inspirationSlot(input: unknown) {
  const v = slotRequest.parse(input)
  const { userId } = await requireUser()
  await ownProject(userId, v.projectId)
  const db = adminClient(), id = crypto.randomUUID()
  const link = async (path: string) => {
    const signed = await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: false })
    if (signed.error) throw signed.error
    return { path, token: signed.data.token }
  }
  return { id, bucket: MEDIA_BUCKET, sheets: await Promise.all(Array.from({ length: v.sheets }, (_, i) => link(sheetPath(userId, id, i)))), video: v.video ? await link(videoPath(userId, id)) : null }
}

/** Step 2: listens to the video if asked, lets the built-in intelligence take it apart, and keeps the result with the project. */
export async function analyseInspiration(input: unknown, provider: AIProvider = new AnthropicProvider()) {
  const v = inspirationRequest.parse(input)
  const { userId } = await requireUser()
  await ownProject(userId, v.projectId)
  const db = adminClient(), store = db.storage.from(MEDIA_BUCKET)
  const paths = Array.from({ length: v.sheets }, (_, i) => sheetPath(userId, v.id, i))
  const sheets = await Promise.all(paths.map(async (p) => {
    const file = await store.download(p)
    if (file.error) throw new Error('sheet_missing')
    return Buffer.from(await file.data.arrayBuffer())
  }))
  // A sheet must really be a JPEG of a sane size, whatever the browser sent.
  if (sheets.some((b) => b.length > SHEET_BYTES || b.length < 200 || b[0] !== 0xff || b[1] !== 0xd8)) throw new Error('invalid_sheet')
  const video = v.video ? await store.createSignedUrl(videoPath(userId, v.id), 3600) : null
  const hasVideo = Boolean(video && !video.error && video.data?.signedUrl)
  const row = { id: v.id, user_id: userId, project_id: v.projectId, title: v.title, liked: v.liked, voice: v.voice, language: v.language, duration: v.duration, frames: v.frames, sheet_paths: paths, analysis: { video: hasVideo } as Json }
  const { error } = await db.from('inspirations').insert(row)
  if (error) throw error
  let transcript: TranscriptLine[] | undefined, heard: 'yes' | 'no' | 'failed' = 'no'
  if (v.sound && hasVideo) {
    try { transcript = transcriptLines((await (await accountClient(userId)).transcribe(video!.data!.signedUrl)).words).filter((l) => (l.at ?? 0) >= v.from - 0.5 && (l.at ?? 0) <= (v.to ?? v.duration)); heard = transcript.length ? 'yes' : 'no' }
    catch (e) { heard = 'failed'; console.error('inspiration transcript failed', e instanceof Error ? e.message.slice(0, 60) : 'unknown') }
  }
  try {
    const result = await provider.stream({ ...analysisPrompt({ ...v, transcript }), images: sheets.map((b) => ({ base64: b.toString('base64'), mime: 'image/jpeg' as const })), maxTokens: 16000 }, () => {})
    const analysis: InspirationAnalysis = { ...parseAnalysis(result.text), video: hasVideo, ...(v.to !== undefined || v.from > 0 ? { range: [v.from, v.to ?? v.duration] as [number, number] } : {}), ...(transcript?.length ? { transcript } : {}) }
    const done = await db.from('inspirations').update({ status: 'ready', analysis: analysis as unknown as Json, model: result.model, input_tokens: result.usage.input_tokens, output_tokens: result.usage.output_tokens }).eq('id', v.id)
    if (done.error) throw done.error
    return { id: v.id, status: 'ready' as const, heard }
  } catch (e) {
    console.error('inspiration analysis failed', e instanceof Error ? e.message.slice(0, 80) : 'unknown')
    await db.from('inspirations').update({ status: 'failed' }).eq('id', v.id)
    return { id: v.id, status: 'failed' as const, heard }
  }
}

export async function listInspirations(projectId?: string) {
  const { supabase, userId } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('inspirations').select('*').eq('project_id', id).is('archived_at', null).order('created_at', { ascending: false }).limit(30)
  if (error) throw error
  const store = adminClient().storage.from(MEDIA_BUCKET)
  const sign = async (path: string) => (path.startsWith(`${userId}/`) ? (await store.createSignedUrl(path, 3600)).data?.signedUrl ?? null : null)
  return Promise.all(data.map(async (r) => {
    const parsed = inspirationAnalysis.safeParse(r.analysis)
    const hasVideo = (r.analysis as { video?: unknown } | null)?.video === true
    return {
      id: r.id, title: r.title, liked: r.liked, voice: r.voice, status: r.status as 'analysing' | 'ready' | 'failed', duration: Number(r.duration), frames: r.frames, createdAt: r.created_at,
      analysis: (parsed.success ? parsed.data : null) as InspirationAnalysis | null,
      sheets: (await Promise.all(r.sheet_paths.map(sign))).filter((u): u is string => Boolean(u)),
      video: hasVideo ? await sign(videoPath(userId, r.id)) : null,
      cost: r.input_tokens != null && r.output_tokens != null ? actualCost(r.input_tokens, r.output_tokens, parsed.success && parsed.data.transcript?.length ? Number(r.duration) : 0, prices()) : null,
    }
  }))
}
export type Inspiration = Awaited<ReturnType<typeof listInspirations>>[number]

/** 1 idea of 1 inspiration, addressed as "<id>.<number>", for the first writing step. */
export async function inspirationIdea(ref: string) {
  const [id, n] = ref.split('.')
  if (!z.uuid().safeParse(id).success || !/^[1-5]$/.test(n ?? '')) return null
  const { supabase } = await requireUser()
  const { data } = await supabase.from('inspirations').select('analysis').eq('id', id).is('archived_at', null).maybeSingle()
  const parsed = inspirationAnalysis.safeParse(data?.analysis)
  return parsed.success ? parsed.data.ideas[Number(n) - 1] ?? null : null
}
/** Takes an inspiration off the page and frees the space its video took. */
export async function archiveInspiration(id: string) {
  const { userId } = await requireUser()
  const db = adminClient()
  const { error } = await db.from('inspirations').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
  await db.storage.from(MEDIA_BUCKET).remove([videoPath(userId, id)])
}
