import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { runMediaScript } from '../media-compute'
import { formatOf } from '../variants-validation'
import type { Word } from '../moments/shared'
import { buildAss, wordsOnTimeline, type CaptionStyle } from './captions'
import { FORMATS, type PlanPart, type SeriesSettings } from './plan'
import { renderScript } from './render-script'
import { captionFonts } from './fonts.generated'

// The tables are newer than the generated types, so they are addressed without them.
const db = () => adminClient() as unknown as SupabaseClient
type Item = { id: string; series_id: string; user_id: string; position: number; title: string; board: string; parts: PlanPart[]; style: CaptionStyle; duration: number; status: string }

async function save(id: string, patch: Record<string, unknown>) {
  const { error } = await db().from('series_items').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/** The items of a series that wait to be cut, in their order. */
export async function queuedItems(seriesId: string) {
  const { data, error } = await db().from('series_items').select('id').eq('series_id', seriesId).eq('status', 'queued').order('position')
  if (error) throw error
  return (data ?? []).map((r) => r.id as string)
}

/** Cuts 1 item of a series and lays the finished clip into the gallery. A failure stays on that item, the series goes on. */
export async function renderItem(itemId: string) {
  // Claims the item in 1 conditional update, so 2 workflows that reach the same item never both cut it.
  const { data: claimed, error } = await db().from('series_items').update({ status: 'rendering', error: null, updated_at: new Date().toISOString() }).eq('id', itemId).eq('status', 'queued').select('*')
  if (error) throw error
  if (!claimed || claimed.length !== 1) return
  const it = claimed[0] as Item
  try {
    const { data: series, error: se } = await db().from('series').select('id,project_id,settings').eq('id', it.series_id).eq('user_id', it.user_id).single()
    if (se) throw se
    const settings = series.settings as SeriesSettings
    const { width, height } = FORMATS[settings.format]
    const clipIds = [...new Set(it.parts.map((p) => p.clipId))]
    const { data: clips, error: ce } = await db().from('source_clips').select('id,file_path').eq('user_id', it.user_id).in('id', clipIds)
    if (ce) throw ce
    const { data: reads, error: re } = await db().from('clip_readings').select('clip_id,words').eq('user_id', it.user_id).in('clip_id', clipIds)
    if (re) throw re
    const sources: string[] = []
    for (const id of clipIds) {
      const c = clips.find((x) => x.id === id)
      if (!c) throw new Error('clip_missing')
      const signed = await db().storage.from(MEDIA_BUCKET).createSignedUrl(c.file_path as string, 3600)
      if (signed.error) throw signed.error
      sources.push(signed.data.signedUrl)
    }
    const wordsOf = (clipId: string) => ((reads ?? []).find((r) => r.clip_id === clipId)?.words ?? []) as Word[]
    const words = wordsOnTimeline(it.parts.map((p) => ({ from: p.from, to: p.to, words: wordsOf(p.clipId) })))
    const duration = it.parts.reduce((n, p) => n + (p.to - p.from), 0)
    const ass = buildAss({ width, height, duration, words, style: it.style, title: it.board })
    let music: { url: string; gain: number } | undefined
    let musicLabel = ''
    if (settings.musicId) {
      const { data: track, error: me } = await db().from('music_tracks').select('name,file_path').eq('id', settings.musicId).eq('user_id', it.user_id).maybeSingle()
      if (me) throw me
      if (track) {
        const signed = await db().storage.from(MEDIA_BUCKET).createSignedUrl(track.file_path as string, 3600)
        if (signed.error) throw signed.error
        music = { url: signed.data.signedUrl, gain: words.length ? settings.musicGain : Math.min(1, settings.musicGain * 2.4) }
        musicLabel = String(track.name ?? '')
      }
    }
    const variantId = crypto.randomUUID()
    const filePath = `${it.user_id}/variant-${variantId}.mp4`, thumbPath = `${it.user_id}/variant-${variantId}-thumb.jpg`
    const [up, upThumb] = await Promise.all([filePath, thumbPath].map((path) => db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true })))
    if (up.error) throw up.error
    if (upThumb.error) throw upThumb.error
    const result = JSON.parse((await runMediaScript(renderScript, {
      sources, parts: it.parts.map((p) => ({ source: clipIds.indexOf(p.clipId), from: p.from, to: p.to })), width, height, fit: settings.fit,
      ass, fonts: captionFonts, music, speech: words.length > 0, upload: up.data.signedUrl, thumbUpload: upThumb.data.signedUrl, thumbAt: 1.2,
    })).toString()) as { bytes: number; duration: number }
    const { error: ve } = await db().from('variants').insert({
      id: variantId, user_id: it.user_id, project_id: series.project_id, title: (it.board || it.title || `Clip ${it.position + 1}`).slice(0, 120), hook: it.board.slice(0, 80),
      format: formatOf(width, height), duration: result.duration, width, height, subtitles: it.style === 'headline' || it.style === 'single' ? 'words' : 'sentences',
      music_id: music ? settings.musicId : null, music_label: musicLabel.slice(0, 120), plan: { series: it.series_id, item: it.position, style: it.style, parts: it.parts },
      source: 'render', status: 'new', file_path: filePath, thumbnail_path: thumbPath, content_type: 'video/mp4', byte_size: result.bytes,
    })
    if (ve) throw ve
    await save(it.id, { status: 'ready', variant_id: variantId })
  } catch (e) {
    console.error('series item failed', e instanceof Error ? e.name : 'unknown')
    await save(it.id, { status: 'failed', error: e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : 'render_failed' }).catch(() => {})
  }
}

/** A series is done when nothing of it waits or runs any more. */
export async function finishSeries(seriesId: string) {
  const { count, error } = await db().from('series_items').select('id', { count: 'exact', head: true }).eq('series_id', seriesId).in('status', ['queued', 'rendering'])
  if (error) throw error
  if (!count) await db().from('series').update({ status: 'done', updated_at: new Date().toISOString() }).eq('id', seriesId)
}
