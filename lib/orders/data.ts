import 'server-only'
import { z } from 'zod'
import { start } from 'workflow/api'
import type { SupabaseClient } from '@supabase/supabase-js'
import de from '@/app/[lang]/dictionaries/de.json'
import en from '@/app/[lang]/dictionaries/en.json'
import es from '@/app/[lang]/dictionaries/es.json'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { AnthropicProvider } from '../ai/anthropic'
import type { AIProvider } from '../ai/provider'
import { accountClient } from '../elevenlabs/account'
import { runOrder } from '@/workflows/order'
import { jsonOf, UNDERSTAND_SYSTEM, understandPrompt } from './prompt'
import { beginCut } from '../cut-writer'
import { orderOfVariant } from './bildplan'
import { partClips, speakersOf } from './wish'
import { DEFAULT_SPEC, fitSpec, keepVideo, ORDER_FORMATS, orderSpec, outputsOf, toSpec, understoodSchema, type FromVideo, type Lang, type OrderOutput, type OrderSpec } from './shared'
import type { Format } from '../series/plan'

const db = () => adminClient() as unknown as SupabaseClient
const DICT = { de, en, es }
const langOf = z.enum(['de', 'en', 'es'])

async function ownProject(userId: string, projectId: string) {
  const { data, error } = await db().from('projects').select('id').eq('id', projectId).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('not_found')
}
const thumbLinks = async (paths: (string | null)[]) => {
  const list = paths.filter((p): p is string => !!p)
  if (!list.length) return new Map<string, string>()
  const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUrls(list, 3600)
  if (error) throw error
  return new Map(data.filter((s) => s.path && s.signedUrl).map((s) => [s.path!, s.signedUrl]))
}

/** What the order window offers to pick from: the clips of the project and its music. */
export async function orderContext(userId: string, projectId: string) {
  await ownProject(userId, z.uuid().parse(projectId))
  const [{ data: clips, error: ce }, { data: music, error: me }] = await Promise.all([
    db().from('source_clips').select('id,name,folder,duration,width,height,thumbnail_path').eq('user_id', userId).eq('project_id', projectId).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }).limit(200),
    db().from('music_tracks').select('id,name').eq('user_id', userId).eq('project_id', projectId).is('archived_at', null).order('created_at', { ascending: false }).limit(50),
  ])
  if (ce) throw ce
  if (me) throw me
  const links = await thumbLinks((clips ?? []).map((c) => c.thumbnail_path as string | null))
  return {
    clips: (clips ?? []).map((c) => ({ id: c.id as string, name: c.name as string, folder: (c.folder as string | null) ?? '', duration: Number(c.duration), width: Number(c.width), height: Number(c.height), thumb: c.thumbnail_path ? links.get(c.thumbnail_path as string) ?? null : null })),
    music: (music ?? []).map((m) => ({ id: m.id as string, name: m.name as string })),
  }
}

const GALLERY_FOLDER = { de: 'Galerie', en: 'Gallery', es: 'Galería' } as const
const PICK_COLS = 'id,name,folder,duration,width,height,thumbnail_path'
type PickRow = { id: string; name: string; folder: string | null; duration: number; width: number; height: number; thumbnail_path: string | null }

/**
 * The material a wish on a finished video works with. A video the director cut (for an order or a series) gives the clips it stands on: the finished video already
 * has captions and music in its picture, a clip from it would carry them twice. Every other video (uploaded, joined elsewhere) becomes
 * material itself: 1 entry that points at the same file, made once and found again the next time. Nothing is copied.
 */
export async function materialOfVideo(userId: string, input: unknown) {
  const v = z.object({ variantId: z.uuid(), lang: langOf }).parse(input)
  const { data: row, error } = await db().from('variants').select('id,project_id,title,plan,duration,width,height,file_path,thumbnail_path,content_type,byte_size').eq('id', v.variantId).eq('user_id', userId).is('archived_at', null).neq('status', 'uploading').maybeSingle()
  if (error) throw error
  if (!row) throw new Error('not_found')
  const ready = () => db().from('source_clips').select(PICK_COLS).eq('user_id', userId).eq('project_id', row.project_id).eq('status', 'ready').is('archived_at', null)
  let rows: PickRow[] = []
  const found = await orderOfVariant(userId, v.variantId)
  // A video of an order knows its clips through the order's plan, a video of a series through its own parts.
  const behind = found?.group ? speakersOf(found.group) : partClips(row.plan)
  if (behind.length) {
    const { data, error: ce } = await ready().in('id', behind)
    if (ce) throw ce
    rows = behind.map((id) => (data as PickRow[]).find((c) => c.id === id)).filter((c): c is PickRow => !!c)
  }
  if (!rows.length) {
    const { data: have, error: he } = await ready().eq('file_path', row.file_path).order('created_at').limit(1)
    if (he) throw he
    rows = have as PickRow[]
  }
  if (!rows.length) {
    const { data: made, error: me } = await db().from('source_clips').insert({
      user_id: userId, project_id: row.project_id, name: String(row.title).trim().slice(0, 120) || 'Video', folder: GALLERY_FOLDER[v.lang], file_path: row.file_path, thumbnail_path: row.thumbnail_path,
      content_type: row.content_type, byte_size: row.byte_size, duration: row.duration, width: row.width, height: row.height, status: 'ready',
    }).select(PICK_COLS).single()
    if (me) throw me
    rows = [made as PickRow]
  }
  const links = await thumbLinks(rows.map((c) => c.thumbnail_path))
  return { clips: rows.map((c) => ({ id: c.id, name: c.name, folder: c.folder ?? '', duration: Number(c.duration), width: Number(c.width), height: Number(c.height), thumb: c.thumbnail_path ? links.get(c.thumbnail_path) ?? null : null })) }
}

const understandRequest = z.object({ projectId: z.uuid(), clipIds: z.array(z.uuid()).min(1).max(40), wish: z.string().trim().max(2000), lang: langOf, variantId: z.uuid().optional() })

/** The finished video a wish is about, as it is now: its format and length, and the caption style of the version it is. */
async function fromVideo(userId: string, projectId: string, variantId: string): Promise<FromVideo | null> {
  const { data: row, error } = await db().from('variants').select('id,title,format,duration,project_id').eq('id', variantId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!row || row.project_id !== projectId || !(ORDER_FORMATS as string[]).includes(String(row.format))) return null
  const found = await orderOfVariant(userId, variantId)
  return { title: String(row.title ?? ''), format: row.format as Format, duration: Number(row.duration) || 0, ...(found ? { length: found.out.length ?? 'full', style: found.out.style } : {}) }
}

/** Reads the wish with the model and writes the order down as understood. Nothing runs yet. */
export async function understandOrder(userId: string, input: unknown, provider: AIProvider = new AnthropicProvider()) {
  const v = understandRequest.parse(input)
  await ownProject(userId, v.projectId)
  const { data: clips, error } = await db().from('source_clips').select('id,name,duration,width,height').eq('user_id', userId).eq('project_id', v.projectId).in('id', v.clipIds).eq('status', 'ready').is('archived_at', null)
  if (error) throw error
  const ordered = v.clipIds.map((id) => clips.find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c)
  if (!ordered.length) throw new Error('clip_missing')
  const { data: reads } = await db().from('clip_readings').select('clip_id,status,summary,words').in('clip_id', ordered.map((c) => c.id))
  const { data: music } = await db().from('music_tracks').select('id,name').eq('user_id', userId).eq('project_id', v.projectId).is('archived_at', null).limit(50)
  const tracks = (music ?? []).map((m) => ({ id: m.id as string, name: m.name as string }))
  const from = v.variantId ? await fromVideo(userId, v.projectId, v.variantId) : null
  let spec: OrderSpec = { ...DEFAULT_SPEC, group: ordered.length > 1 ? 'together' : 'each', ...(from ? { formats: [from.format] } : {}) }
  if (v.wish) {
    const clipInfo = ordered.map((c) => { const r = (reads ?? []).find((x) => x.clip_id === c.id); return { name: c.name as string, duration: Number(c.duration), width: Number(c.width), height: Number(c.height), summary: r?.status === 'ready' ? String(r.summary ?? '') : '', speech: r?.status === 'ready' ? Array.isArray(r.words) && r.words.length > 0 : null } })
    const ask = async (correction?: string) => {
      const result = await provider.stream({
        system: UNDERSTAND_SYSTEM,
        prompt: understandPrompt({ lang: v.lang, wish: v.wish, music: tracks, styleNames: DICT[v.lang].series.styleNames as Record<string, string>, clips: clipInfo, from, correction }),
        maxTokens: 1200,
      }, () => {})
      const answer = jsonOf(result.text) as Record<string, unknown> | null
      // Only the length fields, no words of the wish: shows in the logs whether the model wrote the lengths the way the parser expects.
      console.info('order understood lengths', JSON.stringify({ length: answer?.length ?? null, lengths: answer?.lengths ?? null }).slice(0, 200))
      const raw = understoodSchema.parse(answer)
      return { raw, spec: toSpec(raw, { musicIds: tracks.map((t) => t.id), clips: ordered.length }) }
    }
    let got = await ask()
    spec = got.spec
    if (from) {
      // A wish on a video changes only what it names. When the model changed more, it is asked once more with the video's own values,
      // so its sentence says what will really be made; whatever it still changes is put back by hand.
      const kept = keepVideo(got.spec, got.raw.asked, from, ordered.length)
      if (kept.back.length) {
        const own = { formats: `format ${from.format}`, length: `length ${from.length}`, captions: `captions ${from.style ?? 'none'}` }
        got = await ask(`Correction: the wish does not name ${kept.back.join(', ')}, so the video keeps its own: ${kept.back.map((k) => own[k]).join(', ')}. Answer again with exactly these, and say them in the summary.`)
        spec = keepVideo(got.spec, got.raw.asked, from, ordered.length).spec
      }
    }
  }
  const { data: row, error: ie } = await db().from('orders').insert({ user_id: userId, project_id: v.projectId, wish: v.wish, lang: v.lang, clip_ids: ordered.map((c) => c.id), spec }).select('id').single()
  if (ie) throw ie
  return orderView(userId, row.id as string)
}

const startRequest = z.object({ spec: orderSpec })

/** "Los": the order with the building blocks as the user left them goes to the director. Only the first press counts. */
export async function startOrder(userId: string, orderId: string, input: unknown) {
  const { spec: asked } = startRequest.parse(input)
  const id = z.uuid().parse(orderId)
  const { data: o, error } = await db().from('orders').select('id,lang,clip_ids,status,project_id').eq('id', id).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!o) throw new Error('not_found')
  if (o.status !== 'understood') return orderView(userId, id)
  if (asked.target === 'cut' && asked.group === 'together' && (o.clip_ids as string[]).length < 2) asked.group = 'each'
  const spec = fitSpec(asked, (o.clip_ids as string[]).length)
  const { data: claimed, error: ce } = await db().from('orders').update({ spec, status: 'running', stage: 'wait', updated_at: new Date().toISOString() }).eq('id', id).eq('status', 'understood').select('id')
  if (ce) throw ce
  if (claimed?.length === 1) {
    // A cut gets its cutting table right away, so "Los" can lead straight to the Director's Cut and the reading can be watched there.
    if (spec.target === 'cut') {
      try { await db().from('orders').update({ cut_session_id: await beginCut(userId, o.project_id as string, spec.summary || 'Director') }).eq('id', id) } catch (e) { console.error('order cut session failed', e instanceof Error ? e.message : 'unknown') }
    }
    try {
      const run = await start(runOrder, [id])
      await db().from('orders').update({ workflow_id: run.runId }).eq('id', id)
    } catch {
      await db().from('orders').update({ status: 'failed', stage: 'done', error: 'dispatch_failed' }).eq('id', id)
    }
  }
  return orderView(userId, id)
}

export type OrderView = {
  id: string; status: 'understood' | 'running' | 'done' | 'failed'; stage: string; wish: string; lang: Lang; spec: OrderSpec; error: string | null
  clips: { id: string; name: string; duration: number; width: number; height: number; thumb: string | null; read: 'ready' | 'busy' | 'failed' | 'none' }[]
  outputs: (OrderOutput & { thumb: string | null })[]; preview: OrderOutput[]; cutSessionId: string | null; seriesId: string | null; series: { total: number; ready: number; failed: number } | null
}

/** Everything the order window shows about 1 order. */
export async function orderView(userId: string, orderId: string): Promise<OrderView> {
  const { data: o, error } = await db().from('orders').select('*').eq('id', z.uuid().parse(orderId)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!o) throw new Error('not_found')
  const ids = o.clip_ids as string[]
  const [{ data: clips }, { data: reads }] = await Promise.all([
    db().from('source_clips').select('id,name,duration,width,height,thumbnail_path').in('id', ids),
    db().from('clip_readings').select('clip_id,status').in('clip_id', ids),
  ])
  const outputs = (o.outputs ?? []) as OrderOutput[]
  const vIds = outputs.map((x) => x.variantId).filter((x): x is string => !!x)
  const { data: variants } = vIds.length ? await db().from('variants').select('id,thumbnail_path').in('id', vIds) : { data: [] as { id: string; thumbnail_path: string | null }[] }
  const links = await thumbLinks([...(clips ?? []).map((c) => c.thumbnail_path as string | null), ...(variants ?? []).map((v) => v.thumbnail_path as string | null)])
  let series: OrderView['series'] = null
  if (o.series_id) {
    const { data: items } = await db().from('series_items').select('status').eq('series_id', o.series_id).neq('status', 'dropped')
    series = { total: items?.length ?? 0, ready: (items ?? []).filter((x) => x.status === 'ready').length, failed: (items ?? []).filter((x) => x.status === 'failed').length }
  }
  const spec = o.spec as OrderSpec
  const lang = o.lang as Lang
  const named = ids.map((id) => (clips ?? []).find((c) => c.id === id)).filter((c): c is NonNullable<typeof c> => !!c)
  return {
    id: o.id as string, status: o.status, stage: o.stage as string, wish: o.wish as string, lang, spec, error: (o.error as string | null) ?? null,
    clips: named.map((c) => {
      const r = (reads ?? []).find((x) => x.clip_id === c.id)?.status as string | undefined
      return { id: c.id as string, name: c.name as string, duration: Number(c.duration), width: Number(c.width), height: Number(c.height), thumb: c.thumbnail_path ? links.get(c.thumbnail_path as string) ?? null : null, read: r === 'ready' ? 'ready' : r === 'failed' ? 'failed' : r ? 'busy' : 'none' }
    }),
    outputs: outputs.map((x) => { const v = (variants ?? []).find((y) => y.id === x.variantId); return { ...x, thumb: v?.thumbnail_path ? links.get(v.thumbnail_path) ?? null : null } }),
    // Before "Los", the window shows which versions the building blocks will make.
    preview: o.status === 'understood' ? outputsOf(spec, named.map((c) => c.name as string), lang, DICT[lang].series.styleNames as Record<string, string>) : [],
    cutSessionId: (o.cut_session_id as string | null) ?? null, seriesId: (o.series_id as string | null) ?? null, series,
  }
}

/** A spoken wish: the recording is written down with the user's own transcription account and then deleted. */
export async function transcribeWish(userId: string, audio: ArrayBuffer, type: string) {
  if (audio.byteLength < 2000) throw new Error('recording_too_short')
  if (audio.byteLength > 4_000_000) throw new Error('recording_too_long')
  // The storage takes webm as video/webm (it carries only sound here) and the iPhone's recordings as audio/mp4.
  const mp4 = type.includes('mp4') || type.includes('m4a') || type.includes('aac')
  if (!mp4 && !type.includes('webm')) throw new Error('recording_format')
  const path = `${userId}/order-wish-${crypto.randomUUID()}.${mp4 ? 'm4a' : 'webm'}`
  const up = await db().storage.from(MEDIA_BUCKET).upload(path, audio, { contentType: mp4 ? 'audio/mp4' : 'video/webm' })
  if (up.error) throw up.error
  try {
    const s = await db().storage.from(MEDIA_BUCKET).createSignedUrl(path, 600)
    if (s.error) throw s.error
    const client = await accountClient(userId)
    const out = await client.transcribe(s.data.signedUrl, 'scribe_v2', 60000)
    return out.text.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim()
  } finally {
    await db().storage.from(MEDIA_BUCKET).remove([path])
  }
}
