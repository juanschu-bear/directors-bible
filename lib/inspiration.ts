import 'server-only'
import { z } from 'zod'
import { hookAsIdea } from './hooks'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { getProjectId } from './projects'
import { MEDIA_BUCKET } from './media'
import { AnthropicProvider } from './ai/anthropic'
import type { AIProvider } from './ai/provider'
import type { Database, Json } from './supabase/database.types'
import { accountClient } from './elevenlabs/account'
import { actualCost, estimateCost, estimateIdeasCost, inspirationRequest, packAnalysis, PRICES, readAnalysis, readMeta, retryRequest, SHEET_BYTES, slotRequest, transcriptLines, type InspirationMeta, type Prices } from './inspiration-shared'
import { runRow, type RunIO, type RunStanding } from './inspiration-run'
import { getBrand, groundFor } from './knowledge'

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

/** The routes that run an analysis are cut off by the platform after 300 seconds (their maxDuration). A run that started longer ago than that is dead and can be started again. */
const STALE_AFTER_MS = 310_000
type Row = Database['public']['Tables']['inspirations']['Row']
const viewStatus = (r: Pick<Row, 'status' | 'analysis' | 'created_at'>): 'analysing' | 'ready' | 'failed' =>
  r.status === 'ready' ? 'ready' : r.status === 'analysing' && Date.now() - Date.parse(readMeta(r.analysis).startedAt ?? r.created_at) < STALE_AFTER_MS ? 'analysing' : 'failed'
/** How things stand with 1 row, as both routes answer. */
const standing = (r: Row): RunStanding => ({ id: r.id, status: viewStatus(r), heard: readMeta(r.analysis).heard, ideas: readAnalysis(r.analysis)?.ideas.length ?? 0 })

async function loadSheets(paths: string[]) {
  const store = adminClient().storage.from(MEDIA_BUCKET)
  const sheets = await Promise.all(paths.map(async (p) => {
    const file = await store.download(p)
    if (file.error) throw new Error('sheet_missing')
    return Buffer.from(await file.data.arrayBuffer())
  }))
  // A sheet must really be a JPEG of a sane size, whatever the browser sent.
  if (sheets.length === 0 || sheets.some((b) => b.length > SHEET_BYTES || b.length < 200 || b[0] !== 0xff || b[1] !== 0xd8)) throw new Error('invalid_sheet')
  return sheets
}

/** What a run reads and writes for 1 row. The course of the run itself is in inspiration-run, where it is tested. */
function rowIO(row: Row, loaded?: Buffer[]): RunIO {
  const db = adminClient()
  return {
    // Taking the row only succeeds while it still is as it was read, so 2 requests for the same row never both run it.
    take: async (analysis) => {
      const taken = await db.from('inspirations').update({ status: 'analysing', analysis: analysis as unknown as Json }).eq('id', row.id).eq('status', row.status).select('id')
      if (taken.error) throw taken.error
      return taken.data.length > 0
    },
    save: async ({ analysis, ...rest }) => {
      const { error } = await db.from('inspirations').update({ ...rest, ...(analysis ? { analysis: analysis as unknown as Json } : {}) }).eq('id', row.id)
      if (error) throw error
    },
    sheets: async () => loaded ?? loadSheets(row.sheet_paths),
    listen: async (withinMs) => {
      const connected = await db.from('elevenlabs_connections').select('user_id').eq('user_id', row.user_id).maybeSingle()
      if (!connected.data) return null
      const link = await db.storage.from(MEDIA_BUCKET).createSignedUrl(videoPath(row.user_id, row.id), 3600)
      if (link.error || !link.data?.signedUrl) throw new Error('video_missing')
      return transcriptLines((await (await accountClient(row.user_id)).transcribe(link.data.signedUrl, undefined, withinMs)).words)
    },
    ground: () => groundFor(row.user_id, row.language),
    categories: async () => { const { data } = await db.from('inspirations').select('category').eq('user_id', row.user_id).is('archived_at', null).neq('category', ''); return [...new Set((data ?? []).map((r) => r.category))].slice(0, 20) },
  }
}
const execute = (row: Row, provider: AIProvider, arrived: number, loaded?: Buffer[], rewrite = false) => runRow({ row, io: rowIO(row, loaded), provider, arrived, rewrite })

/**
 * Step 2: listens to the video if asked, lets the built-in intelligence take it apart, and keeps the result with the project.
 * The same hand-over may arrive more than once (a phone that lost its connection asks again): there is 1 run per video, and every further request is told how that run stands.
 */
export async function analyseInspiration(input: unknown, provider: AIProvider = new AnthropicProvider()) {
  const arrived = Date.now()
  const v = inspirationRequest.parse(input)
  const { userId } = await requireUser()
  await ownProject(userId, v.projectId)
  const db = adminClient()
  const known = async () => { const { data, error } = await db.from('inspirations').select('*').eq('id', v.id).eq('user_id', userId).maybeSingle(); if (error) throw error; return data }
  const before = await known()
  if (before) return standing(before)
  const paths = Array.from({ length: v.sheets }, (_, i) => sheetPath(userId, v.id, i))
  const sheets = await loadSheets(paths)
  const video = v.video ? await db.storage.from(MEDIA_BUCKET).createSignedUrl(videoPath(userId, v.id), 60) : null
  const hasVideo = Boolean(video && !video.error && video.data?.signedUrl)
  const meta: InspirationMeta = { video: hasVideo, range: v.to !== undefined || v.from > 0 ? [v.from, v.to ?? v.duration] : null, listen: v.sound && hasVideo, startedAt: new Date().toISOString(), heard: null, transcript: [] }
  const { data: row, error } = await db.from('inspirations').insert({ id: v.id, user_id: userId, project_id: v.projectId, title: v.title, liked: v.liked, voice: v.voice, language: v.language, duration: v.duration, frames: v.frames, sheet_paths: paths, status: 'analysing', analysis: packAnalysis(meta, null, []) as unknown as Json }).select('*').single()
  if (error) {
    // 2 hand-overs of the same video at the same moment: the other one wrote the row first and runs it.
    const other = error.code === '23505' ? await known() : null
    if (other) return standing(other)
    throw error
  }
  return execute(row, provider, arrived, sheets)
}

/** Starts again what did not finish: the whole analysis after a failure, or only the ideas when the breakdown is already there. Nothing is uploaded again. */
export async function retryInspiration(input: unknown, provider: AIProvider = new AnthropicProvider()) {
  const arrived = Date.now()
  const { id, ideas } = retryRequest.parse(input)
  const { userId } = await requireUser()
  const { data: row, error } = await adminClient().from('inspirations').select('*').eq('id', id).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('not_found')
  const now = standing(row)
  // A run that is still alive is left alone, and a finished one has nothing left to do.
  if (now.status === 'analysing' || (now.status === 'ready' && now.ideas > 0 && !ideas)) return now
  return execute(row, provider, arrived, undefined, ideas)
}

/** The newest inspirations of the open project. `also` names 1 entry that has to be among them, however old it is. */
export async function listInspirations(projectId?: string, also?: string) {
  const { supabase, userId } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('inspirations').select('*').eq('project_id', id).is('archived_at', null).order('created_at', { ascending: false }).limit(30)
  if (error) throw error
  if (also && z.uuid().safeParse(also).success && !data.some((r) => r.id === also)) {
    const extra = await supabase.from('inspirations').select('*').eq('id', also).eq('project_id', id).is('archived_at', null).maybeSingle()
    if (extra.data) data.push(extra.data)
  }
  const store = adminClient().storage.from(MEDIA_BUCKET), p = prices()
  const metas = new Map(data.map((r) => [r.id, readMeta(r.analysis)]))
  // Every address of the page is asked for in 1 request; what that does not return is asked for 1 by 1.
  const wanted = data.flatMap((r) => [...r.sheet_paths, ...(metas.get(r.id)!.video ? [videoPath(userId, r.id)] : [])]).filter((path) => path.startsWith(`${userId}/`))
  const address = new Map<string, string>()
  if (wanted.length > 0) {
    const all = await store.createSignedUrls(wanted, 3600).catch(() => null)
    for (const s of all?.data ?? []) if (s.path && s.signedUrl && !s.error) address.set(s.path, s.signedUrl)
    await Promise.all(wanted.filter((path) => !address.has(path)).map(async (path) => { const one = await store.createSignedUrl(path, 3600); if (one.data?.signedUrl) address.set(path, one.data.signedUrl) }))
  }
  const listen = data.some((r) => r.status !== 'ready') ? await canListen() : false
  const brand = (await getBrand().catch(() => null))?.ready ?? false
  const ideasCost = estimateIdeasCost(p)
  return data.map((r) => {
    const meta = metas.get(r.id)!, analysis = readAnalysis(r.analysis), status = viewStatus(r), duration = Number(r.duration)
    const ideasMissing = Boolean(analysis) && analysis!.ideas.length === 0
    // What starting again would cost: everything when there is no breakdown yet, only the ideas otherwise.
    const again = status === 'analysing' ? null : !analysis ? estimateCost(r.sheet_paths.map(() => ({ w: 2576, h: 2576 })), duration, listen && meta.listen && meta.video && meta.heard !== 'yes' && meta.heard !== 'no', p) : ideasMissing ? estimateIdeasCost(p) : null
    return {
      id: r.id, title: r.title, liked: r.liked, voice: r.voice, category: r.category ?? '', status, duration, frames: r.frames, createdAt: r.created_at,
      analysis, ideasMissing, heard: meta.heard,
      sheets: r.sheet_paths.map((path) => address.get(path)).filter((u): u is string => Boolean(u)),
      video: meta.video ? address.get(videoPath(userId, r.id)) ?? null : null,
      cost: r.input_tokens != null && r.output_tokens != null && r.input_tokens + r.output_tokens > 0 ? actualCost(r.input_tokens, r.output_tokens, meta.heard === 'yes' || meta.heard === 'no' ? duration : 0, p) : null,
      retry: again ? { low: again.low + again.sound, high: again.high + again.sound } : null,
      // Ideas are written from the brand. Without one there is nothing to write them from.
      brand,
      rewrite: analysis && status !== 'analysing' ? { low: ideasCost.low, high: ideasCost.high } : null,
    }
  })
}
export type Inspiration = Awaited<ReturnType<typeof listInspirations>>[number]

/** 1 idea for the first writing step: of 1 inspiration, addressed as "<id>.<number>", or 1 hook, addressed as "h.<id>". */
export async function inspirationIdea(ref: string) {
  // "h.<id>" is a hook: the first sentence is the idea, the rest is still to be written.
  if (ref.startsWith('h.')) return hookAsIdea(ref.slice(2))
  const [id, n] = ref.split('.')
  if (!z.uuid().safeParse(id).success || !/^[1-5]$/.test(n ?? '')) return null
  const { supabase } = await requireUser()
  const { data } = await supabase.from('inspirations').select('analysis').eq('id', id).is('archived_at', null).maybeSingle()
  return readAnalysis(data?.analysis)?.ideas[Number(n) - 1] ?? null
}
/** Takes an inspiration off the page and frees the space its video took. */
export async function archiveInspiration(id: string) {
  const { userId } = await requireUser()
  const db = adminClient()
  const { error } = await db.from('inspirations').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
  await db.storage.from(MEDIA_BUCKET).remove([videoPath(userId, id)])
}
