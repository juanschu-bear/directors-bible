import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import de from '@/app/[lang]/dictionaries/de.json'
import en from '@/app/[lang]/dictionaries/en.json'
import es from '@/app/[lang]/dictionaries/es.json'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { runMediaScript } from '../media-compute'
import { AnthropicProvider } from '../ai/anthropic'
import type { AIProvider } from '../ai/provider'
import { formatOf } from '../variants-validation'
import { beginCut, cutEvents, cutPicture, cutUploads, endCut } from '../cut-writer'
import type { CutStep, Txt } from '../cut-events'
import { startReading } from '../moments/data'
import type { Measures, Moment, Word } from '../moments/shared'
import { buildAss, lines, wordsOnTimeline } from '../series/captions'
import { captionFonts } from '../series/fonts.generated'
import { FORMATS } from '../series/plan'
import { createSeriesFor, startSeriesFor } from '../series/data'
import { orderRenderScript } from './render-script'
import { jsonOf, PLAN_SYSTEM } from './prompt'
import { cleanTitle, cutParts, cutPlanSchema, groupsOf, outputsOf, partsLength, sentences, wholeParts, type CutClip, type CutPart, type CutPlan, type Lang, type OrderOutput, type OrderSpec } from './shared'

/**
 * The director in the cloud. It waits until the clips are read, plans the cut with the model, renders every version on its own,
 * lays them into the gallery and reports every step to the Director's Cut, so the cutting table can be watched while it works.
 */
const db = () => adminClient() as unknown as SupabaseClient
const DICT = { de, en, es }
const READ_SILENT_MS = 15 * 60 * 1000
const L = (d: string, e: string, s: string): Txt => ({ de: d, en: e, es: s })

export type OrderGroup = { clips: number[]; video?: number; sources: string[]; title: string; parts: CutPart[]; crop: CutPlan['crop'] }
export type OrderPlan = { groups: OrderGroup[] }
type Row = { id: string; user_id: string; project_id: string; status: string; stage: string; wish: string; lang: Lang; clip_ids: string[]; spec: OrderSpec; plan: OrderPlan | null; outputs: OrderOutput[]; cut_session_id: string | null; series_id: string | null; error: string | null }
type Clip = { id: string; name: string; duration: number; width: number; height: number; file_path: string; thumbnail_path: string | null; content_type: string; byte_size: number }
type Read = { clip_id: string; status: string; error: string | null; updated_at: string; summary: string; words: Word[]; measures: Measures | null; moments: Moment[] }

async function load(id: string) {
  const { data, error } = await db().from('orders').select('*').eq('id', id).single()
  if (error) throw error
  return data as Row
}
async function save(id: string, patch: Partial<Record<keyof Row, unknown>>) {
  const { error } = await db().from('orders').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
const code = (e: unknown, fallback: string) => (e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : fallback)
export async function failOrder(id: string, error: string) {
  const o = await load(id)
  await save(id, { status: 'failed', stage: 'done', error: error.slice(0, 200) })
  if (o.cut_session_id) await endCut(o.user_id, o.cut_session_id, 'stopped', null).catch(() => {})
}
async function clipsOf(userId: string, ids: string[]) {
  if (!ids.length) return [] as Clip[]
  const { data, error } = await db().from('source_clips').select('id,name,duration,width,height,file_path,thumbnail_path,content_type,byte_size').eq('user_id', userId).in('id', ids).eq('status', 'ready').is('archived_at', null)
  if (error) throw error
  return ids.map((id) => (data as Clip[]).find((c) => c.id === id)).filter((c): c is Clip => !!c)
}
async function readsOf(ids: string[]) {
  if (!ids.length) return [] as Read[]
  const { data, error } = await db().from('clip_readings').select('clip_id,status,error,updated_at,summary,words,measures,moments').in('clip_id', ids)
  if (error) throw error
  return data as Read[]
}
async function signed(path: string) {
  const s = await db().storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600)
  if (s.error) throw s.error
  return s.data.signedUrl
}

/** Step 1: are the clips read? Clips without a reading get one started; a reading that failed fails the order with its reason. */
export async function readiness(orderId: string): Promise<'ready' | 'wait' | 'failed'> {
  const o = await load(orderId)
  if (o.status !== 'running') return 'failed'
  if (o.spec.target === 'gallery') return 'ready'
  const clips = await clipsOf(o.user_id, o.clip_ids)
  if (clips.length !== o.clip_ids.length) { await failOrder(orderId, 'clip_missing'); return 'failed' }
  const reads = await readsOf(o.clip_ids)
  let waiting = false
  for (const c of clips) {
    const r = reads.find((x) => x.clip_id === c.id)
    const dead = r && (r.status === 'queued' || r.status === 'reading') && Date.now() - Date.parse(r.updated_at) > READ_SILENT_MS
    if (!r || dead) { await startReading(o.user_id, c.id, o.lang); waiting = true; continue }
    if (r.status === 'failed') { await failOrder(orderId, r.error === 'no_voice_account' ? 'no_voice_account' : 'reading_failed'); return 'failed' }
    if (r.status !== 'ready') waiting = true
  }
  if (o.stage === 'wait') await save(orderId, { stage: 'read' })
  return waiting ? 'wait' : 'ready'
}

/** Step 2: plans the order. A cut gets its plan from the model; a series is handed to the series; a gallery order just files the videos. Gives back how many versions are to render. */
export async function planOrder(orderId: string, provider: AIProvider = new AnthropicProvider()): Promise<number> {
  const o = await load(orderId)
  if (o.status !== 'running') return 0
  try {
    if (o.spec.target === 'gallery') { await fileToGallery(o); return 0 }
    if (o.spec.target === 'series') { await toSeries(o); return 0 }
    await save(orderId, { stage: 'plan' })
    const clips = await clipsOf(o.user_id, o.clip_ids)
    const reads = await readsOf(o.clip_ids)
    // Pictures for covering the speaker: the other clips of the project, when the order asks for them.
    let pictures: Clip[] = []
    let pictureReads: Read[] = []
    if (o.spec.broll) {
      const { data, error } = await db().from('source_clips').select('id,name,duration,width,height,file_path,thumbnail_path,content_type,byte_size').eq('user_id', o.user_id).eq('project_id', o.project_id).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }).limit(60)
      if (error) throw error
      pictures = (data as Clip[]).filter((c) => !o.clip_ids.includes(c.id))
      pictureReads = await readsOf(pictures.map((p) => p.id))
      // Material with a reading first: the director knows what is in it.
      pictures = pictures.sort((a, b) => Number(!!pictureReads.find((r) => r.clip_id === b.id)?.summary) - Number(!!pictureReads.find((r) => r.clip_id === a.id)?.summary)).slice(0, 14)
    }
    const groups = groupsOf(o.spec, clips.length)
    const planned: OrderGroup[] = []
    for (const g of groups) planned.push(...(await planGroup(o, g.map((i) => clips[i]), reads, pictures, pictureReads, provider, g)))
    const styleNames = DICT[o.lang].series.styleNames as Record<string, string>
    const outputs = outputsOf(o.spec, clips.map((c) => c.name), o.lang, styleNames)
    const session = await beginCut(o.user_id, o.project_id, o.spec.summary || clips[0]?.name || 'Director')
    await save(orderId, { plan: { groups: planned }, outputs, cut_session_id: session, stage: 'render' })
    await reportPlan(o.user_id, session, planned[0], [...clips, ...pictures], reads, o.spec)
    return outputs.length
  } catch (e) {
    console.error('order plan failed', e instanceof Error ? e.message : 'unknown')
    await failOrder(orderId, code(e, 'plan_failed'))
    return 0
  }
}

async function thumbBase64(path: string | null) {
  if (!path) return null
  const f = await db().storage.from(MEDIA_BUCKET).download(path)
  if (f.error) return null
  return Buffer.from(await f.data.arrayBuffer()).toString('base64')
}

/**
 * The model plans the videos of a group of clips: 1 cut per video, each with its own sentences. If its answer cannot be read,
 * the sentences are shared out in order, so every video still gets its own part of the material: never nothing.
 */
async function planGroup(o: Row, speaking: Clip[], reads: Read[], pictures: Clip[], pictureReads: Read[], provider: AIProvider, group: number[]): Promise<OrderGroup[]> {
  const all = [...speaking, ...pictures]
  const n = Math.max(1, o.spec.videos ?? 1)
  const cutClips: CutClip[] = all.map((c) => {
    const r = [...reads, ...pictureReads].find((x) => x.clip_id === c.id)
    const words = speaking.includes(c) && Array.isArray(r?.words) ? r!.words : []
    return { duration: Number(c.duration), words, sentences: sentences(words), video: true }
  })
  const maxS = o.spec.length === 'full' ? null : o.spec.length
  const every = cutClips.flatMap((c, i) => (i < speaking.length ? c.sentences.map((_, s) => ({ clip: i, s })) : []))
  // Fallback: the sentences in order, cut into n equal stretches.
  const fallbacks: CutPlan[] = Array.from({ length: n }, (_, v) => ({ title: '', keep: every.slice(Math.floor((every.length * v) / n), Math.floor((every.length * (v + 1)) / n)), zoom: [], broll: [], crop: [] }))
  const plans: CutPlan[] = [...fallbacks]
  const hasWords = cutClips.slice(0, speaking.length).some((c) => c.sentences.length)
  if (hasWords) {
    const prompt = [
      `Videos to cut: ${n}.`,
      `Order: ${o.spec.summary || o.wish}`,
      `Length limit per video: ${maxS ? `${maxS} s` : 'none, keep everything that carries'}. Pauses out: ${o.spec.pauses}. Move in on the speaker: ${o.spec.zoom}. Pictures over the speaker: ${o.spec.broll && pictures.length > 0}. Captions: ${o.spec.captions.length > 0}.`,
      ...speaking.map((c, i) => {
        const r = reads.find((x) => x.clip_id === c.id)
        const moments = (r?.moments ?? []).map((m) => `  ${m.kind} ${m.from.toFixed(1)}-${m.to.toFixed(1)}: ${m.title}`).join('\n')
        return `Speaking clip ${i}: "${c.name}", ${Number(c.duration).toFixed(1)} s, ${c.width}x${c.height}\nSentences:\n${cutClips[i].sentences.map((s, k) => `  ${k}. [${s.from.toFixed(1)}-${s.to.toFixed(1)}] ${s.text}`).join('\n')}\nMoments:\n${moments || '  none'}`
      }),
      pictures.length && o.spec.broll ? `Picture clips:\n${pictures.map((p, j) => { const r = pictureReads.find((x) => x.clip_id === p.id); const vis = (r?.moments ?? []).filter((m) => m.kind === 'visual').map((m) => `${m.from.toFixed(1)}-${m.to.toFixed(1)} ${m.title}`).join('; '); return `  ${speaking.length + j}. "${p.name}", ${Number(p.duration).toFixed(1)} s${r?.summary ? `, shows: ${r.summary.slice(0, 200)}` : ''}${vis ? `, pictures: ${vis}` : ''}` }).join('\n')}` : 'Picture clips: none',
      'The images are the first frame of each speaking clip, in order.',
    ].join('\n\n')
    const images = (await Promise.all(speaking.map((c) => thumbBase64(c.thumbnail_path)))).filter((b): b is string => !!b).map((base64) => ({ base64, mime: 'image/jpeg' as const }))
    try {
      const result = await provider.stream({ system: PLAN_SYSTEM, prompt, images, maxTokens: Math.min(16000, 3000 + 2500 * n) }, () => {})
      const answer = jsonOf(result.text) as { cuts?: unknown[] }
      const cuts = Array.isArray(answer?.cuts) ? answer.cuts : [answer]
      const usable = (k: { clip: number; s: number }) => k.clip < speaking.length && !!cutClips[k.clip]?.sentences[k.s]
      for (let v = 0; v < n; v++) {
        const read = cutPlanSchema.safeParse(cuts[v])
        if (read.success && read.data.keep.some(usable)) plans[v] = { ...read.data, keep: read.data.keep.filter((k) => k.clip < speaking.length) }
      }
      // The framing belongs to the clip, not to 1 video: a video without its own takes the first one given.
      const crop = plans.find((p) => p.crop.length)?.crop ?? []
      for (const p of plans) if (!p.crop.length) p.crop = crop
    } catch (e) { console.error('order plan answer unreadable', e instanceof Error ? e.message : 'unknown') }
  }
  return plans.map((plan, v) => {
    let parts = plan.keep.length ? cutParts(plan, cutClips, { pauses: o.spec.pauses, zoom: o.spec.zoom, broll: o.spec.broll, maxS }) : []
    // Material without speech is not cut by sentences: each video plays its own window of the material, as long as the order allows.
    if (!parts.length) parts = wholeParts(speaking.map((c) => Number(c.duration)), maxS, v, n)
    if (!parts.length) throw new Error('nothing_to_cut')
    // Only the clips the film really uses are downloaded for it.
    const used = [...new Set(parts.flatMap((p) => [p.source, ...(p.cover ? [p.cover.source] : [])]))].sort((a, b) => a - b)
    const map = new Map(used.map((u, i) => [u, i]))
    return {
      clips: group,
      video: v,
      sources: used.map((u) => all[u].id),
      title: o.spec.captions.length ? plan.title.slice(0, 70) : '',
      parts: parts.map((p) => ({ ...p, source: map.get(p.source)!, ...(p.cover ? { cover: { ...p.cover, source: map.get(p.cover.source)! } } : {}) })),
      crop: plan.crop.filter((c) => map.has(c.clip)).map((c) => ({ ...c, clip: map.get(c.clip)! })),
    }
  })
}

/** Tells the cutting table what the director did while planning: the material, the voice, which sentences stay, which pauses go, the timeline. */
async function reportPlan(userId: string, session: string, g: OrderGroup, clips: Clip[], reads: Read[], spec: OrderSpec) {
  const byId = new Map(clips.map((c) => [c.id, c]))
  const ev: { step: CutStep; kind: string; data?: Record<string, unknown> }[] = []
  const frames = new Map<string, string | null>()
  for (const id of g.sources) frames.set(id, await cutPicture(userId, session, byId.get(id)?.thumbnail_path ?? null, `clip-${id}.jpg`))
  const minutes = g.sources.reduce((n, id) => n + Number(byId.get(id)?.duration ?? 0), 0) / 60
  ev.push({ step: 'material', kind: 'busy', data: { text: L('Material wird gesichtet', 'Looking through the material', 'Revisando el material') } })
  ev.push({ step: 'material', kind: 'clips', data: { items: g.sources.map((id) => ({ key: id, frame: frames.get(id) ?? null })) } })
  ev.push({ step: 'material', kind: 'log', data: { text: L(`${g.sources.length} Clips, ${minutes.toFixed(1).replace('.', ',')} Minuten Material`, `${g.sources.length} clips, ${minutes.toFixed(1)} minutes of material`, `${g.sources.length} clips, ${minutes.toFixed(1).replace('.', ',')} minutos de material`) } })
  const main = byId.get(g.sources[g.parts[0]?.source ?? 0])
  const r = reads.find((x) => x.clip_id === main?.id)
  if (main && r && r.words?.length) {
    const loud = r.measures?.loudness ?? []
    const lo = Math.min(...loud, -40), hi = Math.max(...loud, -10)
    const step = Math.max(1, Math.ceil(loud.length / 160))
    const peaks = loud.filter((_, i) => i % step === 0).map((v) => Math.round(((v - lo) / Math.max(1, hi - lo)) * 100) / 100)
    const ss = sentences(r.words).slice(0, 120)
    ev.push({ step: 'listen', kind: 'voice', data: { peaks, duration: Number(main.duration) } })
    ev.push({ step: 'listen', kind: 'sentences', data: { items: ss.map((s) => ({ t: s.from, text: s.text.slice(0, 160) })) } })
    const mainIdx = g.sources.indexOf(main.id)
    const kept = new Set<number>()
    for (const p of g.parts.filter((x) => x.source === mainIdx)) ss.forEach((s, i) => { if (s.from < p.to && s.to > p.from) kept.add(i) })
    ev.push({ step: 'select', kind: 'use', data: { items: ss.map((_, i) => ({ i, use: kept.has(i) ? 1 : 0 })) } })
    ev.push({ step: 'select', kind: 'log', data: { text: L(`${kept.size} von ${ss.length} Sätzen bleiben`, `${kept.size} of ${ss.length} sentences stay`, `Se quedan ${kept.size} de ${ss.length} frases`) } })
    // The pauses the cut leaves out between the stretches of the speaking clip.
    const own = g.parts.filter((x) => x.source === mainIdx && !x.cover).sort((a, b) => a.from - b.from)
    const gaps: [number, number][] = []
    for (let i = 1; i < own.length; i++) if (own[i].from - own[i - 1].to > 0.25) gaps.push([Math.round(own[i - 1].to * 100) / 100, Math.round(own[i].from * 100) / 100])
    if (spec.pauses && gaps.length) {
      ev.push({ step: 'pauses', kind: 'gaps', data: { items: gaps.slice(0, 200) } })
      gaps.slice(0, 200).forEach((_, i) => ev.push({ step: 'pauses', kind: 'gap_cut', data: { i } }))
      ev.push({ step: 'pauses', kind: 'tighten', data: { removed: Math.round((Number(main.duration) - partsLength(g.parts)) * 10) / 10 } })
    }
  }
  const duration = partsLength(g.parts)
  ev.push({ step: 'timeline', kind: 'timeline', data: { duration } })
  let at = 0
  for (const p of g.parts) {
    const dur = p.to - p.from, pic = g.sources[p.cover ? p.cover.source : p.source]
    ev.push({ step: 'timeline', kind: 'place', data: { lane: 'pic', at: Math.round(at * 100) / 100, dur: Math.round(dur * 100) / 100, frame: frames.get(pic) ?? null, clip: pic } })
    ev.push({ step: 'timeline', kind: 'place', data: { lane: 'voice', at: Math.round(at * 100) / 100, dur: Math.round(dur * 100) / 100 } })
    at += dur
  }
  if (spec.captions.length) {
    const words = wordsOnTimeline(g.parts.map((p) => ({ from: p.from, to: p.to, words: reads.find((x) => x.clip_id === g.sources[p.source])?.words ?? [] })))
    for (const line of lines(words, 5, 28).slice(0, 14)) ev.push({ step: 'timeline', kind: 'caption', data: { at: line[0].t, text: line.map((w) => w.w).join(' ').slice(0, 80) } })
  }
  if (spec.musicId) ev.push({ step: 'music', kind: 'music', data: { name: L('Musik aus deinem Material', 'Music from your material', 'Música de tu material'), example: false } })
  // The cutting table is fed in small portions, as a cut would report while working.
  for (let i = 0; i < ev.length; i += 40) await cutEvents(userId, session, ev.slice(i, i + 40))
}

/** Step 3: renders 1 version and lays it into the gallery. A failure stays on that version; the others go on. */
export async function renderOutput(orderId: string, index: number) {
  const o = await load(orderId)
  const out = o.outputs[index]
  if (!out || out.status !== 'queued' || o.status !== 'running' || !o.plan) return
  const mark = async (patch: Partial<OrderOutput>) => { const now = await load(orderId); now.outputs[index] = { ...now.outputs[index], ...patch }; await save(orderId, { outputs: now.outputs }) }
  await mark({ status: 'rendering' })
  const session = o.cut_session_id
  try {
    const g = o.plan.groups.find((x) => x.clips.join('+') === out.clips.join('+') && (x.video ?? 0) === (out.video ?? 0))
    if (!g) throw new Error('plan_missing')
    if (session) await cutEvents(o.user_id, session, [{ step: 'check', kind: 'busy', data: { text: { de: `${out.title} wird geschnitten`, en: `Cutting ${out.title}`, es: `Cortando ${out.title}` } } }])
    const clips = await clipsOf(o.user_id, g.sources)
    if (clips.length !== g.sources.length) throw new Error('clip_missing')
    const reads = await readsOf(g.sources)
    const { width, height } = FORMATS[out.format]
    // A version narrower than its material is framed as the director chose; everything else fills the frame from the middle.
    const fits = clips.map((c, i) => {
      const crop = g.crop.find((x) => x.clip === i)
      const narrower = width / height < Number(c.width) / Number(c.height) - 0.1
      return narrower && crop ? { fit: crop.mode, x: crop.x } : { fit: 'cover' as const, x: 0.5 }
    })
    const words = wordsOnTimeline(g.parts.map((p) => ({ from: p.from, to: p.to, words: reads.find((r) => r.clip_id === g.sources[p.source])?.words ?? [] })))
    const duration = partsLength(g.parts)
    const ass = out.style ? buildAss({ width, height, duration, words, style: out.style, title: g.title }) : ''
    let music: { url: string; gain: number } | undefined, musicLabel = ''
    if (o.spec.musicId) {
      const { data: track } = await db().from('music_tracks').select('name,file_path').eq('id', o.spec.musicId).eq('user_id', o.user_id).maybeSingle()
      if (track) { music = { url: await signed(track.file_path as string), gain: words.length ? 0.3 : 0.7 }; musicLabel = String(track.name ?? '') }
    }
    const variantId = crypto.randomUUID()
    const filePath = `${o.user_id}/variant-${variantId}.mp4`, thumbPath = `${o.user_id}/variant-${variantId}-thumb.jpg`
    const [up, upThumb] = await Promise.all([filePath, thumbPath].map((path) => db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true })))
    if (up.error) throw up.error
    if (upThumb.error) throw upThumb.error
    const frames = session ? await cutUploads(o.user_id, session, Array.from({ length: 6 }, (_, i) => `o${index}-f${i}.jpg`)) : []
    const result = JSON.parse((await runMediaScript(orderRenderScript, {
      sources: await Promise.all(clips.map((c) => signed(c.file_path))), parts: g.parts, width, height, fits, ass, fonts: captionFonts, music, speech: words.length > 0,
      upload: up.data.signedUrl, thumbUpload: upThumb.data.signedUrl, thumbAt: 1.2, frameUploads: frames.map((f) => f.url),
    }, { vcpus: 4 })).toString()) as { bytes: number; duration: number; lufs: number | null }
    const subtitles = !out.style ? 'none' : ['cinema', 'quote', 'quiet', 'type', 'board'].includes(out.style) ? 'sentences' : 'words'
    const { error: ve } = await db().from('variants').insert({
      id: variantId, user_id: o.user_id, project_id: o.project_id, title: out.title, hook: g.title.slice(0, 80), format: formatOf(width, height), duration: result.duration, width, height, subtitles,
      music_id: music ? o.spec.musicId : null, music_label: musicLabel.slice(0, 120), plan: { order: o.id, output: out.key, parts: g.parts },
      source: 'render', status: 'new', file_path: filePath, thumbnail_path: thumbPath, content_type: 'video/mp4', byte_size: result.bytes,
    })
    if (ve) throw ve
    await mark({ status: 'ready', variantId, duration: result.duration })
    if (session) await cutEvents(o.user_id, session, [
      ...(frames.length ? [{ step: 'check' as const, kind: 'sheet', data: { frames: frames.map((f) => f.path) } }] : []),
      ...(result.lufs !== null ? [{ step: 'check' as const, kind: 'loudness', data: { lufs: result.lufs, target: -14 } }] : []),
      { step: 'deliver', kind: 'deliver', data: { variantId, title: out.title, duration: result.duration, format: out.format, frame: frames[0]?.path ?? null } },
      { step: 'deliver', kind: 'log', data: { text: { de: `${out.title} liegt in der Galerie`, en: `${out.title} is in the gallery`, es: `${out.title} está en la galería` } } },
    ])
  } catch (e) {
    console.error('order version failed', e instanceof Error ? e.message : 'unknown')
    await mark({ status: 'failed', error: code(e, 'render_failed') }).catch(() => {})
    if (session) await cutEvents(o.user_id, session, [{ step: 'check', kind: 'log', data: { text: { de: `${out.title} ist nicht gelungen`, en: `${out.title} failed`, es: `${out.title} no salió` } } }]).catch(() => {})
  }
}

/** A series order: the series is planned and started from the order's settings; the series page shows its progress. */
async function toSeries(o: Row) {
  const { formatName } = await import('./shared')
  const maxS = o.spec.length === 'full' ? 45 : Math.max(18, o.spec.length)
  const seriesId = await createSeriesFor(o.user_id, {
    projectId: o.project_id, title: (o.spec.summary || `${DICT[o.lang].series.nameDefault}`).slice(0, 120), count: o.spec.count, minS: Math.min(15, maxS - 3), maxS,
    format: o.spec.formats[0], fit: 'cover', styles: o.spec.captions.length ? o.spec.captions : ['glow'], musicId: o.spec.musicId, musicGain: 0.3, clipIds: o.clip_ids,
  })
  await startSeriesFor(o.user_id, seriesId)
  await save(o.id, { series_id: seriesId, stage: 'render', outputs: [{ key: 'series', clips: [], format: o.spec.formats[0], style: o.spec.captions[0] ?? null, title: formatName(o.spec.formats[0], o.lang), status: 'rendering', variantId: null, duration: null, error: null }] })
}
/** Polled by the workflow: is the series of this order done? */
export async function seriesDone(orderId: string) {
  const o = await load(orderId)
  if (!o.series_id) return true
  const { data } = await db().from('series').select('status').eq('id', o.series_id).maybeSingle()
  return !data || data.status === 'done'
}

/** A gallery order: every video is filed as a finished version under a clean name. */
async function fileToGallery(o: Row) {
  const clips = await clipsOf(o.user_id, o.clip_ids)
  const outputs: OrderOutput[] = []
  for (const c of clips) {
    const id = crypto.randomUUID(), ext = c.file_path.split('.').pop() ?? 'mp4'
    const filePath = `${o.user_id}/variant-${id}.${ext}`
    const copied = await db().storage.from(MEDIA_BUCKET).copy(c.file_path, filePath)
    if (copied.error) throw copied.error
    let thumb: string | null = null
    if (c.thumbnail_path) { const t = `${o.user_id}/variant-${id}-thumb.jpg`; if (!(await db().storage.from(MEDIA_BUCKET).copy(c.thumbnail_path, t)).error) thumb = t }
    const title = cleanTitle(c.name)
    const { error } = await db().from('variants').insert({ id, user_id: o.user_id, project_id: o.project_id, title, hook: '', format: formatOf(Number(c.width), Number(c.height)), duration: Number(c.duration), width: c.width, height: c.height, subtitles: 'none', music_id: null, music_label: '', plan: { order: o.id }, source: 'upload', status: 'new', file_path: filePath, thumbnail_path: thumb, content_type: c.content_type, byte_size: c.byte_size })
    if (error) throw error
    outputs.push({ key: c.id, clips: [], format: formatOf(Number(c.width), Number(c.height)), style: null, title, status: 'ready', variantId: id, duration: Number(c.duration), error: null })
  }
  await save(o.id, { outputs, stage: 'done' })
}

/** Step 4: the order is done when nothing of it runs any more; failed when nothing came out of it. */
export async function finishOrder(orderId: string) {
  const o = await load(orderId)
  if (o.status !== 'running') return
  const first = o.outputs.find((x) => x.variantId)?.variantId ?? null
  if (o.spec.target === 'cut' && !o.outputs.some((x) => x.status === 'ready')) { await failOrder(orderId, o.outputs[0]?.error ?? 'render_failed'); return }
  // A series counts as done once nothing of it runs any more, even if every clip of it failed; the order only succeeds when at least 1 clip is ready.
  if (o.spec.target === 'series' && o.series_id) {
    const { count } = await db().from('series_items').select('id', { count: 'exact', head: true }).eq('series_id', o.series_id).eq('status', 'ready')
    if (!count) { await failOrder(orderId, 'render_failed'); return }
  }
  await save(orderId, { status: 'done', stage: 'done', ...(o.spec.target === 'series' ? { outputs: o.outputs.map((x) => ({ ...x, status: 'ready' })) } : {}) })
  if (o.cut_session_id) await endCut(o.user_id, o.cut_session_id, 'done', first)
}
