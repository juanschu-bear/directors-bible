import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { start } from 'workflow/api'
import { z } from 'zod'
import { requireUser } from '../auth'
import { adminClient } from '../supabase/admin'
import { signedMediaUrl } from '../media'
import type { Moment, Word } from '../moments/shared'
import { CAPTION_STYLES } from './captions'
import { FORMATS, planSeries, SERIES_LIMITS, type PlanClip, type PlanPart, type SeriesSettings } from './plan'
import { renderSeries } from '../../workflows/series'

// The tables are newer than the generated types, so they are addressed without them.
const untyped = (db: unknown) => db as SupabaseClient

export const seriesRequest = z.object({
  projectId: z.uuid(),
  title: z.string().trim().min(1).max(120),
  count: z.coerce.number().int().min(SERIES_LIMITS.minCount).max(SERIES_LIMITS.maxCount),
  minS: z.coerce.number().min(SERIES_LIMITS.minS).max(SERIES_LIMITS.maxS),
  maxS: z.coerce.number().min(SERIES_LIMITS.minS).max(SERIES_LIMITS.maxS),
  format: z.enum(Object.keys(FORMATS) as [keyof typeof FORMATS, ...Array<keyof typeof FORMATS>]),
  fit: z.enum(['cover', 'frame']),
  styles: z.array(z.enum(CAPTION_STYLES)).min(1).max(CAPTION_STYLES.length),
  musicId: z.uuid().nullable(),
  musicGain: z.coerce.number().min(0.1).max(1).default(0.3),
  clipIds: z.array(z.uuid()).max(300),
}).refine((v) => v.maxS >= v.minS + 3, { message: 'range_too_small', path: ['maxS'] })

/** Plans a series from the moments of the chosen clips (all read clips of the project when none are chosen) and keeps the plan. Nothing is cut yet. */
export async function createSeries(input: unknown) {
  const { userId } = await requireUser()
  return createSeriesFor(userId, input)
}
/** The same, for a user who is known already (an order of the order window, running without a browser). */
export async function createSeriesFor(userId: string, input: unknown) {
  const v = seriesRequest.parse(input)
  const db = untyped(adminClient())
  const { data: project, error: pe } = await db.from('projects').select('id').eq('id', v.projectId).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (pe) throw pe
  if (!project) throw new Error('not_found')
  let q = db.from('clip_readings').select('clip_id,words,moments,measures').eq('user_id', userId).eq('project_id', v.projectId).eq('status', 'ready')
  if (v.clipIds.length) q = q.in('clip_id', v.clipIds)
  const { data: reads, error } = await q
  if (error) throw error
  const { data: alive, error: ae } = await db.from('source_clips').select('id').eq('user_id', userId).eq('project_id', v.projectId).is('archived_at', null)
  if (ae) throw ae
  const live = new Set((alive ?? []).map((c) => c.id as string))
  const clips: PlanClip[] = (reads ?? []).filter((r) => live.has(r.clip_id as string)).map((r) => ({
    id: r.clip_id as string, duration: Number((r.measures as { duration?: number } | null)?.duration ?? 0),
    speech: Array.isArray(r.words) && (r.words as Word[]).length > 0, moments: (r.moments ?? []) as Moment[],
  }))
  const { projectId, title, ...rest } = v
  const settings: SeriesSettings = { ...rest, clipIds: clips.map((c) => c.id) }
  const plan = planSeries(clips, settings)
  if (plan.length === 0) throw new Error('nothing_to_plan')
  const { data: series, error: se } = await db.from('series').insert({ user_id: userId, project_id: projectId, title, settings }).select('id').single()
  if (se) throw se
  const { error: ie } = await db.from('series_items').insert(plan.map((p, i) => ({
    series_id: series.id, user_id: userId, position: i, title: p.title.slice(0, 120), board: p.board.slice(0, 80), parts: p.parts, style: p.style, duration: p.duration, kind: p.kind, variant_of: p.variantOf,
  })))
  if (ie) { await db.from('series').delete().eq('id', series.id); throw ie }
  return series.id as string
}

async function dispatch(db: SupabaseClient, seriesId: string) {
  try {
    const run = await start(renderSeries, [seriesId])
    await db.from('series').update({ workflow_id: run.runId }).eq('id', seriesId)
  } catch {
    await db.from('series_items').update({ status: 'failed', error: 'dispatch_failed' }).eq('series_id', seriesId).eq('status', 'queued')
    throw new Error('series_dispatch_failed')
  }
}

/** Starts cutting every planned item that was not taken out. Only the first press counts. */
export async function startSeries(seriesId: string) {
  const { userId } = await requireUser()
  return startSeriesFor(userId, seriesId)
}
export async function startSeriesFor(userId: string, seriesId: string) {
  const db = untyped(adminClient())
  const { data: claimed, error } = await db.from('series').update({ status: 'rendering', updated_at: new Date().toISOString() }).eq('id', z.uuid().parse(seriesId)).eq('user_id', userId).eq('status', 'planned').select('id')
  if (error) throw error
  if (!claimed?.length) return
  const { error: qe } = await db.from('series_items').update({ status: 'queued', updated_at: new Date().toISOString() }).eq('series_id', seriesId).eq('status', 'planned')
  if (qe) throw qe
  await dispatch(db, seriesId)
}

/** Takes an item out of the plan, or puts it back, while nothing is cut yet. */
export async function toggleItem(itemId: string) {
  const { userId } = await requireUser()
  const db = untyped(adminClient())
  const { data: it, error } = await db.from('series_items').select('id,status,series_id').eq('id', z.uuid().parse(itemId)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!it || (it.status !== 'planned' && it.status !== 'dropped')) return
  await db.from('series_items').update({ status: it.status === 'planned' ? 'dropped' : 'planned', updated_at: new Date().toISOString() }).eq('id', it.id).eq('status', it.status)
}

/** Cuts a failed item again, or one whose render died without saying so (shown as failed after SILENT_AFTER_MS). */
export async function retryItem(itemId: string) {
  const { userId } = await requireUser()
  const db = untyped(adminClient())
  const silentSince = new Date(Date.now() - SILENT_AFTER_MS).toISOString()
  const { data: claimed, error } = await db.from('series_items').update({ status: 'queued', error: null, updated_at: new Date().toISOString() }).eq('id', z.uuid().parse(itemId)).eq('user_id', userId).or(`status.eq.failed,and(status.eq.rendering,updated_at.lt.${silentSince})`).select('series_id')
  if (error) throw error
  if (!claimed?.length) return
  const seriesId = claimed[0].series_id as string
  await db.from('series').update({ status: 'rendering', updated_at: new Date().toISOString() }).eq('id', seriesId)
  await dispatch(db, seriesId)
}

export type SeriesItemView = { id: string; position: number; title: string; board: string; parts: PlanPart[]; style: (typeof CAPTION_STYLES)[number]; duration: number; kind: 'talk' | 'montage'; variantOf: number | null; status: 'planned' | 'dropped' | 'queued' | 'rendering' | 'ready' | 'failed'; error: string | null; thumb: string | null; video: string | null; variantId: string | null }
/** An item that has been rendering this long has died; it shows as failed and can be cut again. */
const SILENT_AFTER_MS = 15 * 60 * 1000

export async function listSeries(projectId: string) {
  const { supabase } = await requireUser()
  const db = untyped(supabase)
  const { data, error } = await db.from('series').select('id,title,status,settings,created_at,series_items(status)').eq('project_id', projectId).is('archived_at', null).order('created_at', { ascending: false }).limit(50)
  // Until the migration has run there are simply no series.
  if (error) return []
  return data.map((s) => {
    const items = (s.series_items ?? []) as { status: string }[]
    return { id: s.id as string, title: s.title as string, status: s.status as string, createdAt: s.created_at as string, settings: s.settings as SeriesSettings, total: items.filter((i) => i.status !== 'dropped').length, ready: items.filter((i) => i.status === 'ready').length, failed: items.filter((i) => i.status === 'failed').length }
  })
}

export async function getSeries(id: string) {
  if (!z.uuid().safeParse(id).success) return null
  const { supabase } = await requireUser()
  const db = untyped(supabase)
  const { data: s, error } = await db.from('series').select('id,project_id,title,status,settings,created_at').eq('id', id).is('archived_at', null).maybeSingle()
  if (error || !s) return null
  const { data: rows, error: ie } = await db.from('series_items').select('id,position,title,board,parts,style,duration,kind,variant_of,status,error,variant_id,updated_at').eq('series_id', id).order('position')
  if (ie) throw ie
  const variantIds = (rows ?? []).map((r) => r.variant_id).filter(Boolean) as string[]
  const { data: variants } = variantIds.length ? await db.from('variants').select('id,file_path,thumbnail_path').in('id', variantIds) : { data: [] }
  const clipIds = [...new Set((rows ?? []).flatMap((r) => (r.parts as PlanPart[]).map((p) => p.clipId)))]
  const { data: clips } = clipIds.length ? await db.from('source_clips').select('id,name,thumbnail_path').in('id', clipIds) : { data: [] }
  const clipThumbs = new Map<string, string | null>()
  for (const c of clips ?? []) clipThumbs.set(c.id as string, await signedMediaUrl(c.thumbnail_path as string | null, 3600))
  const items: SeriesItemView[] = []
  for (const r of rows ?? []) {
    const v = (variants ?? []).find((x) => x.id === r.variant_id)
    const dead = r.status === 'rendering' && Date.now() - Date.parse(r.updated_at as string) > SILENT_AFTER_MS
    const parts = r.parts as PlanPart[]
    items.push({
      id: r.id as string, position: r.position as number, title: r.title as string, board: r.board as string, parts, style: r.style as SeriesItemView['style'], duration: Number(r.duration), kind: r.kind as 'talk' | 'montage', variantOf: r.variant_of as number | null,
      status: dead ? 'failed' : (r.status as SeriesItemView['status']), error: dead ? 'render_timed_out' : (r.error as string | null),
      thumb: v ? await signedMediaUrl(v.thumbnail_path as string | null, 3600) : clipThumbs.get(parts[0]?.clipId) ?? null, video: v ? await signedMediaUrl(v.file_path as string, 3600) : null, variantId: (r.variant_id as string | null) ?? null,
    })
  }
  return { id: s.id as string, projectId: s.project_id as string, title: s.title as string, status: s.status as string, settings: s.settings as SeriesSettings, createdAt: s.created_at as string, items, clipNames: new Map((clips ?? []).map((c) => [c.id as string, c.name as string])) }
}

/** What the form needs: the read clips of the project with their moments counted, and the music tracks. */
export async function seriesSources(projectId: string) {
  const { supabase } = await requireUser()
  const db = untyped(supabase)
  const [{ data: clips }, { data: reads }, { data: music }] = await Promise.all([
    db.from('source_clips').select('id,name,folder,duration,thumbnail_path').eq('project_id', projectId).eq('status', 'ready').is('archived_at', null).order('folder').order('name'),
    db.from('clip_readings').select('clip_id,status,moments').eq('project_id', projectId),
    db.from('music_tracks').select('id,name').eq('project_id', projectId).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }),
  ])
  const readings = new Map((reads ?? []).map((r) => [r.clip_id as string, r]))
  const list = []
  for (const c of clips ?? []) {
    const r = readings.get(c.id as string)
    const moments = r?.status === 'ready' ? ((r.moments ?? []) as Moment[]) : []
    list.push({ id: c.id as string, name: c.name as string, folder: (c.folder as string) ?? '', duration: Number(c.duration), thumb: await signedMediaUrl(c.thumbnail_path as string | null, 3600), read: r?.status === 'ready', moments: moments.length, hooks: moments.filter((m) => m.kind === 'hook').length })
  }
  return { clips: list, music: (music ?? []).map((m) => ({ id: m.id as string, name: m.name as string })) }
}
