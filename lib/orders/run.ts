import 'server-only'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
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
import { beginCut, cutFeed, cutUploads, endCut } from '../cut-writer'
import type { CutStep, Txt } from '../cut-events'
import { startReading } from '../moments/data'
import type { Measures, Moment, Word } from '../moments/shared'
import { buildAss, lines, TITLE_SECONDS, wordsOnTimeline } from '../series/captions'
import { captionFonts } from '../series/fonts.generated'
import { FORMATS } from '../series/plan'
import { createSeriesFor, startSeriesFor } from '../series/data'
import { orderRenderScript } from './render-script'
import { MATTING_MODEL, MATTING_RUNTIME } from './behind-script'
import { graphicsAss } from './graphics'
import { behindMute, behindWindows, clearUnderTitle, graphicsAndSounds, sentencesToPicture, type BehindWindow } from './pictures'
import { chooseFree, freeFootageReady, orientationOf, searchFree, storeFree, type Extra, type FreeVideo } from './free-footage'
import { orderFramesScript } from './frames-script'
import { CHECK_SYSTEM, FRAMING_SYSTEM, jsonOf, LANG_NAME, PLAN_SYSTEM } from './prompt'
import { measuredFindings, rawCheckSchema, seenFindings, selfCheck } from './check'
import { checkState, type CheckFinding } from './check-shared'
import { fixesOf, musicWindows, spellWords, type MusicWindow } from './spots-shared'
import { cleanTitle, cutParts, cutPlanSchema, fitFor, fittingPictures, frameAt, groupsOf, lengthsOf, outputsOf, partsLength, sentences, shorterPlan, steadyFraming, wholeParts, type CutClip, type CutPart, type CutPlan, type Lang, type OrderFrames, type OrderLength, type OrderOutput, type OrderSpec } from './shared'

/**
 * The director in the cloud. It waits until the clips are read, plans the cut with the model, renders every version on its own,
 * lays them into the gallery and reports every step to the Director's Cut, so the cutting table can be watched while it works.
 */
const db = () => adminClient() as unknown as SupabaseClient
const DICT = { de, en, es }
const READ_SILENT_MS = 15 * 60 * 1000
const L = (d: string, e: string, s: string): Txt => ({ de: d, en: e, es: s })

/** What a video was cut from, kept so its pictures can be changed and the video cut again: the plan, every clip it could use, its length limit. */
export type GroupCut = { plan: CutPlan; all: string[]; limit: number | null }
export type OrderGroup = { clips: number[]; video?: number; length?: OrderLength; sources: string[]; title: string; parts: CutPart[]; crop: CutPlan['crop']; cut?: GroupCut; extras?: Record<string, Extra> }
export type OrderPlan = { groups: OrderGroup[]; frames?: OrderFrames }
type Row = { id: string; user_id: string; project_id: string; status: string; stage: string; wish: string; lang: Lang; clip_ids: string[]; spec: OrderSpec; plan: OrderPlan | null; outputs: OrderOutput[]; cut_session_id: string | null; series_id: string | null; error: string | null }
type Clip = { id: string; name: string; duration: number; width: number; height: number; file_path: string; thumbnail_path: string | null; content_type: string; byte_size: number; folder?: string | null }
/** The folder whose clips every project can use as pictures. */
export const ARCHIVE_FOLDERS = ['Archiv', 'Archive', 'Archivo']
const CLIP_COLS = 'id,name,duration,width,height,file_path,thumbnail_path,content_type,byte_size,folder'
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
/**
 * Changes 1 version of an order. Several versions render at once and each writes its own state into the same list, so a write only
 * goes through when nobody wrote in between; otherwise it reads the list again and repeats. No version's state is ever lost.
 */
async function patchOutput(id: string, index: number, patch: Partial<OrderOutput>) {
  for (let attempt = 0; ; attempt++) {
    const { data, error } = await db().from('orders').select('outputs,updated_at').eq('id', id).single()
    if (error) throw error
    const outputs = data.outputs as OrderOutput[]
    if (!outputs[index]) return
    outputs[index] = { ...outputs[index], ...patch }
    const was = String(data.updated_at), next = new Date(Math.max(Date.now(), Date.parse(was) + 1)).toISOString()
    const { data: done, error: we } = await db().from('orders').update({ outputs, updated_at: next }).eq('id', id).eq('updated_at', was).select('id')
    if (we) throw we
    if (done?.length) return
    if (attempt >= 20) throw new Error('order_busy')
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 120))
  }
}
/** The key of a video on the cutting table: a new one gets its own timeline. */
const videoKey = (x: { clips: number[]; video?: number; length?: OrderLength }) => `${x.clips.join('+')}|${x.video ?? 0}|${x.length ?? '-'}`
const code = (e: unknown, fallback: string) => (e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : fallback)
/** What a stopped order tells the person at the cutting table, in their words. */
const WHY_STOPPED: Record<string, Txt> = {
  reading_failed: L('Ein Clip konnte nicht gelesen werden. Im Material auf „Neu lesen“ tippen, dann den Auftrag noch einmal starten.', 'A clip could not be read. Tap “Read again” in Material, then start the order again.', 'Un clip no se pudo leer. Toca «Leer de nuevo» en Material y vuelve a iniciar el encargo.'),
  reading_timed_out: L('Das Lesen der Clips hat zu lange gedauert. Den Auftrag bitte noch einmal starten.', 'Reading the clips took too long. Please start the order again.', 'La lectura de los clips tardó demasiado. Inicia el encargo de nuevo.'),
  clip_missing: L('Ein Clip ist nicht mehr da. Bitte die Clips prüfen und den Auftrag neu starten.', 'A clip is gone. Please check the clips and start the order again.', 'Falta un clip. Revisa los clips y vuelve a iniciar el encargo.'),
  no_voice_account: L('Für die Abschrift fehlt das Sprachkonto. Bitte in den Einstellungen verbinden.', 'The voice account for transcripts is missing. Please connect it in the settings.', 'Falta la cuenta de voz para la transcripción. Conéctala en los ajustes.'),
}
export async function failOrder(id: string, error: string) {
  const o = await load(id)
  await save(id, { status: 'failed', stage: 'done', error: error.slice(0, 200) })
  if (!o.cut_session_id) return
  // The cutting table says why it stopped instead of just going quiet.
  const feed = cutFeed(o.user_id, o.cut_session_id)
  feed.push({ step: 'material', kind: 'log', data: { text: WHY_STOPPED[error] ?? L('Der Auftrag wurde abgebrochen. Bitte noch einmal starten.', 'The order stopped. Please start it again.', 'El encargo se detuvo. Inícialo de nuevo.') } })
  await feed.drain().catch(() => {})
  await endCut(o.user_id, o.cut_session_id, 'stopped', null).catch(() => {})
}
async function clipsOf(userId: string, ids: string[]) {
  if (!ids.length) return [] as Clip[]
  const { data, error } = await db().from('source_clips').select(CLIP_COLS).eq('user_id', userId).in('id', ids).eq('status', 'ready').is('archived_at', null)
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
  if (o.stage === 'wait') {
    await save(orderId, { stage: 'read' })
    // The cutting table is open from the first second: while the clips are read, it says so.
    if (o.cut_session_id && waiting) {
      const feed = cutFeed(o.user_id, o.cut_session_id)
      feed.push({ step: 'material', kind: 'busy', data: { text: clips.length === 1 ? L('Der Clip wird gelesen: Abschrift, Pausen, Momente', 'Reading the clip: transcript, pauses, moments', 'Leyendo el clip: transcripción, pausas, momentos') : L(`${clips.length} Clips werden gelesen: Abschrift, Pausen, Momente`, `Reading ${clips.length} clips: transcript, pauses, moments`, `Leyendo ${clips.length} clips: transcripción, pausas, momentos`) } })
      await feed.drain()
    }
  }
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
      // The project's own clips and the archive, which every project can use.
      const [own, archive] = await Promise.all([
        db().from('source_clips').select(CLIP_COLS).eq('user_id', o.user_id).eq('project_id', o.project_id).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }).limit(60),
        db().from('source_clips').select(CLIP_COLS).eq('user_id', o.user_id).in('folder', ARCHIVE_FOLDERS).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }).limit(40),
      ])
      if (own.error) throw own.error
      if (archive.error) throw archive.error
      pictures = [...(own.data as Clip[]), ...(archive.data as Clip[])].filter((c, i, list) => !o.clip_ids.includes(c.id) && list.findIndex((x) => x.id === c.id) === i)
      pictureReads = await readsOf(pictures.map((p) => p.id))
      // Material with a reading first: the director knows what is in it.
      pictures = pictures.sort((a, b) => Number(!!pictureReads.find((r) => r.clip_id === b.id)?.summary) - Number(!!pictureReads.find((r) => r.clip_id === a.id)?.summary)).slice(0, 24)
    }
    const session = o.cut_session_id ?? (await beginCut(o.user_id, o.project_id, o.spec.summary || clips[0]?.name || 'Director'))
    if (!o.cut_session_id) await save(orderId, { cut_session_id: session })
    const feed = cutFeed(o.user_id, session)
    feed.push({ step: 'material', kind: 'busy', data: { text: L('Der Director sichtet das Material', 'The director looks through the material', 'El director revisa el material') } })
    // While the model plans, the director looks through the material and listens: the pictures come out of the clips 1 by 1 and go onto the table as they exist.
    const groups = groupsOf(o.spec, clips.length)
    const planned: OrderGroup[] = []
    const [frames] = await Promise.all([
      lookThrough(o, session, feed, clips, reads, o.spec.broll ? pictures : []),
      (async () => { for (const g of groups) planned.push(...(await planGroup(o, session, feed, g.map((i) => clips[i]), reads, pictures, pictureReads, provider, g))) })(),
    ])
    const styleNames = DICT[o.lang].series.styleNames as Record<string, string>
    const outputs = outputsOf(o.spec, clips.map((c) => c.name), o.lang, styleNames)
    await save(orderId, { plan: { groups: planned, frames }, outputs, stage: 'render' })
    reportChoice(feed, planned[0], clips, reads, frames, o.spec)
    feed.push(...timelineEvents(planned[0], reads, frames, o.spec, musicOf(o)))
    await feed.drain()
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
async function planGroup(o: Row, session: string, feed: Feed, speaking: Clip[], reads: Read[], pictures: Clip[], pictureReads: Read[], provider: AIProvider, group: number[]): Promise<OrderGroup[]> {
  const all = [...speaking, ...pictures]
  const n = Math.max(1, o.spec.videos ?? 1)
  const cutClips: CutClip[] = all.map((c) => {
    const r = [...reads, ...pictureReads].find((x) => x.clip_id === c.id)
    const words = speaking.includes(c) && Array.isArray(r?.words) ? r!.words : []
    return { duration: Number(c.duration), words, sentences: sentences(words), video: true }
  })
  const lengths = lengthsOf(o.spec)
  // The director plans the longest version; the shorter ones are made from it, so all lengths tell the same story.
  const maxS = lengths[0] === 'full' ? null : lengths[0]
  const every = cutClips.flatMap((c, i) => (i < speaking.length ? c.sentences.map((_, s) => ({ clip: i, s })) : []))
  // Fallback: the sentences in order, cut into n equal stretches.
  const fallbacks: CutPlan[] = Array.from({ length: n }, (_, v) => ({ title: '', keep: every.slice(Math.floor((every.length * v) / n), Math.floor((every.length * (v + 1)) / n)), zoom: [], broll: [], crop: [], rank: [] }))
  const plans: CutPlan[] = [...fallbacks]
  const hasWords = cutClips.slice(0, speaking.length).some((c) => c.sentences.length)
  if (hasWords) {
    const prompt = [
      `Videos to cut: ${n}.`,
      `Order: ${o.spec.summary || o.wish}`,
      `User language: ${LANG_NAME[o.lang]}. Write story, idea and why in ${LANG_NAME[o.lang]}.`,
      `Length limit per video: ${maxS ? `${maxS} s, aim for ${Math.round(maxS * 0.8)} to ${maxS} s` : 'none, keep everything that carries'}.${lengths.length > 1 ? ` Each video also comes in shorter lengths (${lengths.slice(1).map((l) => `${l} s`).join(', ')}), made from your ranking: rank every kept sentence.` : ''} Pauses out: ${o.spec.pauses}. Move in on the speaker: ${o.spec.zoom}. Pictures over the speaker: ${o.spec.broll}. Words behind the head: ${o.spec.behind}. Free database for pictures: ${o.spec.broll && freeFootageReady() ? 'available' : 'not available'}. Captions: ${o.spec.captions.length > 0}.`,
      ...speaking.map((c, i) => {
        const r = reads.find((x) => x.clip_id === c.id)
        const moments = (r?.moments ?? []).map((m) => `  ${m.kind} ${m.from.toFixed(1)}-${m.to.toFixed(1)}: ${m.title}`).join('\n')
        return `Speaking clip ${i}: "${c.name}", ${Number(c.duration).toFixed(1)} s, ${c.width}x${c.height}\nSentences:\n${cutClips[i].sentences.map((s, k) => `  ${k}. [${s.from.toFixed(1)}-${s.to.toFixed(1)}] ${s.text}`).join('\n')}\nMoments:\n${moments || '  none'}`
      }),
      pictures.length && o.spec.broll ? `Picture clips:\n${pictures.map((p, j) => { const r = pictureReads.find((x) => x.clip_id === p.id); const vis = (r?.moments ?? []).filter((m) => m.kind === 'visual').map((m) => `${m.from.toFixed(1)}-${m.to.toFixed(1)} ${m.title}`).join('; '); return `  ${speaking.length + j}. "${p.name}"${p.folder && ARCHIVE_FOLDERS.includes(p.folder) ? ' (archive)' : ''}, ${Number(p.duration).toFixed(1)} s${r?.summary ? `, shows: ${r.summary.slice(0, 200)}` : ''}${vis ? `, pictures: ${vis}` : ''}` }).join('\n')}` : 'Picture clips: none',
      'The images are the first frame of each speaking clip, in order.',
    ].join('\n\n')
    const images = (await Promise.all(speaking.map((c) => thumbBase64(c.thumbnail_path)))).filter((b): b is string => !!b).map((base64) => ({ base64, mime: 'image/jpeg' as const }))
    try {
      const result = await provider.stream({ system: PLAN_SYSTEM, prompt, images, maxTokens: Math.min(24000, 3000 + (o.spec.broll ? 4000 : 2500) * n) }, () => {})
      const answer = jsonOf(result.text) as { cuts?: unknown[] }
      const cuts = Array.isArray(answer?.cuts) ? answer.cuts : [answer]
      const usable = (k: { clip: number; s: number }) => k.clip < speaking.length && !!cutClips[k.clip]?.sentences[k.s]
      for (let v = 0; v < n; v++) {
        const read = cutPlanSchema.safeParse(cuts[v])
        if (read.success && read.data.keep.some(usable)) plans[v] = { ...read.data, keep: read.data.keep.filter((k) => k.clip < speaking.length), broll: fittingPictures(read.data.broll), behind: o.spec.behind ? read.data.behind ?? [] : undefined }
      }
      // The framing belongs to the clip, not to 1 video: a video without its own takes the first one given.
      const crop = plans.find((p) => p.crop.length)?.crop ?? []
      for (const p of plans) if (!p.crop.length) p.crop = crop
    } catch (e) { console.error('order plan answer unreadable', e instanceof Error ? e.message : 'unknown') }
    // A narrower version follows the person who speaks. If this look fails, every clip keeps the framing the director gave it.
    try {
      const changes = await followSpeakers(o, session, speaking, cutClips, plans, provider)
      if (changes) feed.push({ step: 'select', kind: 'log', data: { text: L(`Der Ausschnitt folgt dem, der spricht: ${changes} Wechsel`, `The framing follows whoever speaks: ${changes} changes`, `El encuadre sigue a quien habla: ${changes} cambios`) } })
    } catch (e) { console.error('order framing failed', e instanceof Error ? e.message : 'unknown') }
  }
  // Pictures that are in none of the user's clips are looked for in the free database; what is not found keeps its graphic.
  const extras = o.spec.broll ? await resolveSearches(o, plans, all, cutClips, provider) : {}
  return plans.flatMap((full, v) => lengths.map((length) => {
    const limit = length === 'full' ? null : length
    // A shorter length keeps the opening and the sentences the director ranked highest, in the order of the long version.
    const plan = limit !== null && limit !== maxS && full.keep.length ? shorterPlan(full, cutClips, limit, { pauses: o.spec.pauses, zoom: o.spec.zoom, broll: o.spec.broll }) : full
    // Material without speech is not cut by sentences: each video plays its own window of the material, as long as the order allows.
    return groupOf(o.spec, plan, all, cutClips, extras, limit, { clips: group, video: v, length }, () => wholeParts(speaking.map((c) => Number(c.duration)), limit, v, n))
  }))
}

const MAX_FRAMED = 40

/**
 * Where the speaker of every kept sentence stands, for a version narrower than its clip: a wide picture with 2 people far apart can't
 * show both, so each sentence is framed on the person who speaks it. 1 sharper picture from the middle of each kept sentence, and the
 * model names the place of the speaker's face; the cut follows with a hard cut where the speaker changes, and stays put on small moves.
 * Returns how often the framing changes in the first video. Without pictures or a readable answer nothing changes.
 */
async function followSpeakers(o: Row, session: string, speaking: Clip[], cutClips: CutClip[], plans: CutPlan[], provider: AIProvider): Promise<number> {
  const narrowest = Math.min(...o.spec.formats.map((f) => FORMATS[f].width / FORMATS[f].height))
  const wide = (i: number) => i < speaking.length && Number(speaking[i].width) / Math.max(1, Number(speaking[i].height)) > narrowest + 0.1
  const keyOf = (k: { clip: number; s: number }) => `${k.clip}:${k.s}`
  // A sharp picture of every kept sentence: the plan shows it on its monitor. Only those of wide clips are read for who speaks, with their own budget.
  const kept = [...new Map(plans.flatMap((p) => p.keep).filter((k) => cutClips[k.clip]?.sentences[k.s] && k.clip < speaking.length).map((k) => [keyOf(k), { clip: k.clip, s: k.s }])).values()]
  const asked = sentencesToPicture(kept, wide, MAX_FRAMED)
  if (!asked.length) return 0
  const uploads = await cutUploads(o.user_id, session, asked.map((_, i) => `who${i}.jpg`))
  const used = new Set(asked.map((k) => k.clip))
  const sources = await Promise.all(speaking.map((c, i) => (used.has(i) ? signed(c.file_path) : '')))
  const got: (string | null)[] = asked.map(() => null)
  await runMediaScript(orderFramesScript, { sources, width: 720, shots: asked.map((k, i) => { const x = cutClips[k.clip].sentences[k.s]; return { source: k.clip, t: (x.from + x.to) / 2, url: uploads[i].url } }) }, {
    onLine: (line) => {
      if (!line.startsWith('@@')) return
      try { const m = JSON.parse(line.slice(2)) as { k: string; i: number }; if (m.k === 'shot' && m.i >= 0 && m.i < asked.length) got[m.i] = uploads[m.i].path } catch { /* a broken line is skipped */ }
    },
  })
  // The picture of each moment stays with the sentence: the plan shows it, so a wrong framing is seen and changed with 1 tap.
  const pictureOf = new Map(asked.map((k, i) => [keyOf(k), got[i]]))
  const withPictures = (p: CutPlan) => { p.keep = p.keep.map((k) => { const f = pictureOf.get(keyOf(k)); return f ? { ...k, f } : k }) }
  const wideAsked = asked.map((k, i) => ({ k, i })).filter((x) => wide(x.k.clip))
  if (wideAsked.length < 2) { plans.forEach(withPictures); return 0 }
  const pictures = await Promise.all(wideAsked.map((x) => thumbBase64(got[x.i])))
  const shown = wideAsked.map((x, n) => ({ k: x.k, b: pictures[n] })).filter((x): x is { k: { clip: number; s: number }; b: string } => !!x.b)
  if (shown.length < 2) { plans.forEach(withPictures); return 0 }
  const said = (clip: number, s: number) => (cutClips[clip].sentences[s]?.text ?? '').slice(0, 180)
  const prompt = shown.map(({ k }, i) => `Picture ${i + 1}, clip ${k.clip}: "${said(k.clip, k.s)}"\n  before: "${said(k.clip, k.s - 1)}"\n  after: "${said(k.clip, k.s + 1)}"`).join('\n')
  const result = await provider.stream({ system: FRAMING_SYSTEM, prompt, images: shown.map((x) => ({ base64: x.b, mime: 'image/jpeg' as const })), maxTokens: 2000 }, () => {})
  const read = z.object({ x: z.array(z.number().min(0).max(1).nullable()) }).safeParse(jsonOf(result.text))
  if (!read.success) { plans.forEach(withPictures); return 0 }
  const where = new Map(shown.map((x, i) => [keyOf(x.k), read.data.x[i] ?? null]))
  if (![...where.values()].some((x) => x !== null)) { plans.forEach(withPictures); return 0 }
  let first = 0
  plans.forEach((p, v) => {
    const base = (clip: number) => p.crop.find((c) => c.clip === clip)?.x ?? 0.5
    const xs = steadyFraming(p.keep.map((k) => ({ clip: k.clip, x: wide(k.clip) ? (where.get(keyOf(k)) ?? null) : null })), base)
    p.keep = p.keep.map((k, i) => {
      const f = pictureOf.get(keyOf(k))
      if (!wide(k.clip)) return f ? { ...k, f } : k
      const seen = where.get(keyOf(k))
      return { ...k, x: xs[i], ...(seen === null || seen === undefined ? { u: true } : {}), ...(f ? { f } : {}) }
    })
    // Following the speaker replaces showing the whole wide picture small: the clip is filled and framed on whoever speaks.
    p.crop = p.crop.map((c) => (wide(c.clip) ? { ...c, mode: 'cover' as const } : c))
    if (v === 0) first = xs.filter((x, i) => i > 0 && p.keep[i].clip === p.keep[i - 1].clip && wide(p.keep[i].clip) && x !== xs[i - 1]).length
  })
  return first
}

/**
 * Turns a plan into the video the render cuts: the exact parts, only the clips it really uses (those are downloaded for it), their framing.
 * The plan and every clip it could use stay with the video, so its pictures can be changed later and the video cut again.
 */
export function groupOf(spec: OrderSpec, plan: CutPlan, all: { id: string }[], cutClips: CutClip[], extras: Record<string, Extra>, limit: number | null, base: Pick<OrderGroup, 'clips' | 'video' | 'length'>, whole?: () => CutPart[]): OrderGroup {
  let parts = plan.keep.length ? cutParts(plan, cutClips, { pauses: spec.pauses, zoom: spec.zoom, broll: spec.broll, maxS: limit }) : []
  if (!parts.length && whole) parts = whole()
  if (!parts.length) throw new Error('nothing_to_cut')
  const used = [...new Set(parts.flatMap((p) => [p.source, ...(p.cover ? [p.cover.source] : [])]))].sort((a, b) => a - b)
  const map = new Map(used.map((u, i) => [u, i]))
  return {
    ...base,
    cut: { plan, all: all.map((c) => c.id), limit },
    extras,
    sources: used.map((u) => all[u].id),
    title: spec.captions.length ? plan.title.slice(0, 70) : '',
    parts: parts.map((p) => ({ ...p, source: map.get(p.source)!, ...(p.cover ? { cover: { ...p.cover, source: map.get(p.cover.source)! } } : {}) })),
    crop: plan.crop.filter((c) => map.has(c.clip)).map((c) => ({ ...c, clip: map.get(c.clip)! })),
  }
}

/** The clips a plan can use, in the plan's numbering, with what the cut needs of them: length and, for speaking clips, their words. */
export async function cutClipsOf(userId: string, cut: GroupCut, extras: Record<string, Extra> = {}): Promise<{ all: { id: string }[]; cutClips: CutClip[] }> {
  const own = await clipsOf(userId, cut.all.filter((id) => !id.startsWith('x:')))
  const speaking = new Set(cut.plan.keep.map((k) => cut.all[k.clip]))
  const reads = await readsOf([...speaking].filter((id) => id && !id.startsWith('x:')))
  const cutClips = cut.all.map((id) => {
    const e = extras[id], c = own.find((x) => x.id === id)
    const words = speaking.has(id) ? (reads.find((r) => r.clip_id === id)?.words ?? []) : []
    // A clip that is gone counts as 0 seconds long: no picture is taken from it any more.
    return { duration: e ? e.duration : c ? Number(c.duration) : 0, words, sentences: sentences(words), video: !!(e || c) }
  })
  return { all: cut.all.map((id) => ({ id })), cutClips }
}

/**
 * Every picture of the plans that asked for a search: the hits of each search are looked at at once, the chosen clip is copied into the
 * user's storage and becomes 1 more clip the cut can use. A search that finds nothing (or no free database) leaves a gap with its graphic.
 */
async function resolveSearches(o: Row, plans: CutPlan[], all: Clip[], cutClips: CutClip[], provider: AIProvider): Promise<Record<string, Extra>> {
  const extras: Record<string, Extra> = {}
  const wanted = plans.flatMap((p) => p.broll.filter((b) => b.kind === 'search'))
  if (!wanted.length) return extras
  const key = (q?: string) => (q ?? '').toLowerCase().trim()
  const queries = [...new Set(wanted.map((b) => key(b.query)).filter(Boolean))].slice(0, 6)
  const index = new Map<string, number>()
  if (freeFootageReady() && queries.length) {
    try {
      const { width, height } = FORMATS[o.spec.formats[0]]
      const hits = await Promise.all(queries.map((q) => searchFree(q, orientationOf(width, height)).catch(() => [] as FreeVideo[])))
      const items = queries.map((q, i) => ({ query: q, idea: wanted.find((b) => key(b.query) === q)?.idea ?? q, hits: hits[i] })).filter((x) => x.hits.length)
      const picks = await chooseFree(provider, items)
      for (const [i, pick] of picks.entries()) {
        if (!pick) continue
        const id = `x:pexels-${pick.id}`
        const extra = extras[id] ?? (await storeFree(db(), o.user_id, pick).catch(() => null))
        if (!extra) continue
        extras[id] = extra
        if (!all.some((c) => c.id === id)) {
          all.push({ id, name: extra.name, duration: extra.duration, width: extra.width, height: extra.height, file_path: extra.path, thumbnail_path: extra.preview, content_type: 'video/mp4', byte_size: 0 })
          cutClips.push({ duration: extra.duration, words: [], sentences: [], video: true })
        }
        index.set(items[i].query, all.findIndex((c) => c.id === id))
      }
    } catch (e) { console.error('order free footage failed', e instanceof Error ? e.message : 'unknown') }
  }
  for (const b of wanted) {
    const at = index.get(key(b.query))
    if (at === undefined) { b.kind = 'gap'; continue }
    // A found clip starts a moment in, where it has settled, and leaves room for the whole picture.
    b.kind = 'clip'; b.clip = at; b.from = Math.max(0, Math.min(1, cutClips[at].duration - b.dur - 0.5))
  }
  return extras
}

/** The clips a video is cut from, in the order of its sources: the user's own clips and the clips copied from the free database. */
async function sourcesOf(userId: string, g: OrderGroup): Promise<Clip[]> {
  const own = await clipsOf(userId, g.sources.filter((id) => !id.startsWith('x:')))
  return g.sources.map((id) => {
    const e = g.extras?.[id]
    if (e) return { id, name: e.name, duration: e.duration, width: e.width, height: e.height, file_path: e.path, thumbnail_path: e.preview, content_type: 'video/mp4', byte_size: 0 }
    return own.find((c) => c.id === id)
  }).filter((c): c is Clip => !!c)
}

type Feed = ReturnType<typeof cutFeed>
type Ev = { step: CutStep; kind: string; data?: Record<string, unknown> }
const r2 = (n: number) => Math.round(n * 100) / 100
const musicOf = (o: Row) => (o.spec.musicId ? L('Musik aus deinem Material', 'Music from your material', 'Música de tu material') : null)

/**
 * The material and the voice, as the director takes them in: from every clip a few pictures over its whole length, then every sentence
 * with the picture of its moment. The pictures are cut out in isolated compute; each one goes onto the table the moment it is uploaded.
 * Pictures are a view of the work, never a condition for it: if they fail, the order goes on without them.
 */
async function lookThrough(o: Row, session: string, feed: Feed, clips: Clip[], reads: Read[], pictures: Clip[]): Promise<OrderFrames> {
  type Shot = { clip: Clip; source: number; t: number; kind: 'over' | 'sent' | 'pic'; k: number; of: number; text?: string }
  const shots: Shot[] = []
  const all = [...clips, ...pictures.slice(0, 8)]
  clips.forEach((c, ci) => { const d = Number(c.duration), n = Math.max(3, Math.min(8, Math.round(d / 4))); for (let k = 0; k < n; k++) shots.push({ clip: c, source: ci, t: (d * (k + 0.5)) / n, kind: 'over', k, of: n }) })
  pictures.slice(0, 8).forEach((c, pi) => { const d = Number(c.duration); for (let k = 0; k < 3; k++) shots.push({ clip: c, source: clips.length + pi, t: (d * (k + 0.5)) / 3, kind: 'pic', k, of: 3 }) })
  clips.forEach((c, ci) => {
    const ss = sentences(reads.find((r) => r.clip_id === c.id)?.words ?? [])
    const step = Math.max(1, Math.ceil(ss.length / 60))
    ss.forEach((x, k) => { if (k % step === 0) shots.push({ clip: c, source: ci, t: x.from + Math.min(0.4, (x.to - x.from) / 2), kind: 'sent', k, of: ss.length, text: x.text }) })
  })
  const frames: OrderFrames = {}
  if (!shots.length) return frames
  const uploads = await cutUploads(o.user_id, session, shots.map((_, i) => `m${i}.jpg`))
  const sources = await Promise.all(all.map((c) => signed(c.file_path)))
  const got: (string | null | undefined)[] = shots.map(() => undefined)
  let next = 0, voiced: string | null = null
  const emit = (i: number) => {
    const sh = shots[i], frame = got[i] ?? null
    if (frame) (frames[sh.clip.id] ??= []).push({ t: r2(sh.t), path: frame })
    if (sh.kind === 'over') {
      if (sh.k === 0) feed.push({ step: 'material', kind: 'clips', data: { items: [{ key: sh.clip.id, frame }] } })
      if (frame) feed.push({ step: 'material', kind: 'frame', data: { frame } })
      if (sh.k === sh.of - 1) {
        const r = reads.find((x) => x.clip_id === sh.clip.id), n = sentences(r?.words ?? []).length, d = Number(sh.clip.duration)
        feed.push({ step: 'material', kind: 'log', data: { text: L(`${sh.clip.name}: ${clockOf(d)} Minuten, ${n} Sätze`, `${sh.clip.name}: ${clockOf(d)} minutes, ${n} sentences`, `${sh.clip.name}: ${clockOf(d)} minutos, ${n} frases`) } })
      }
    } else if (sh.kind === 'pic') {
      if (sh.k === 0) feed.push({ step: 'material', kind: 'clips', data: { items: [{ key: sh.clip.id, frame }] } })
    } else {
      if (voiced !== sh.clip.id) {
        voiced = sh.clip.id
        const r = reads.find((x) => x.clip_id === sh.clip.id)
        feed.push({ step: 'listen', kind: 'voice', data: { peaks: peaksOf(r), duration: Number(sh.clip.duration) } })
      }
      feed.push({ step: 'listen', kind: 'sentences', data: { items: [{ t: r2(sh.t), text: (sh.text ?? '').slice(0, 160) }] } })
      if (frame) feed.push({ step: 'listen', kind: 'frame', data: { frame } })
    }
  }
  const advance = () => { while (next < shots.length && got[next] !== undefined) emit(next++) }
  try {
    await runMediaScript(orderFramesScript, { sources, shots: shots.map((x, i) => ({ source: x.source, t: x.t, url: uploads[i].url })) }, {
      onLine: (line) => {
        if (!line.startsWith('@@')) return
        try { const m = JSON.parse(line.slice(2)) as { k: string; i: number }; if (m.i >= 0 && m.i < shots.length) { got[m.i] = m.k === 'shot' ? uploads[m.i].path : null; advance() } } catch { /* a broken line is skipped */ }
      },
    })
  } catch (e) { console.error('order frames failed', e instanceof Error ? e.message : 'unknown') }
  // Whatever did not come out still gets its sentence on the table, without a picture.
  for (let i = next; i < shots.length; i++) if (got[i] === undefined) got[i] = null
  advance()
  for (const list of Object.values(frames)) list.sort((x, y) => x.t - y.t)
  feed.push({ step: 'select', kind: 'busy', data: { text: L('Der Director wählt die Sätze aus', 'The director picks the sentences', 'El director elige las frases') } })
  return frames
}
const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
function peaksOf(r: Read | undefined) {
  const loud = r?.measures?.loudness ?? []
  if (!loud.length) return []
  const lo = Math.min(...loud, -40), hi = Math.max(...loud, -10), step = Math.max(1, Math.ceil(loud.length / 160))
  return loud.filter((_, i) => i % step === 0).map((v) => r2((v - lo) / Math.max(1, hi - lo)))
}

/** What the director chose for the first video: every sentence on its own, kept or dropped, with its picture; then the pauses that go. */
function reportChoice(feed: Feed, g: OrderGroup, clips: Clip[], reads: Read[], frames: OrderFrames, spec: OrderSpec) {
  const main = clips.find((c) => c.id === g.sources[g.parts[0]?.source ?? 0])
  const r = reads.find((x) => x.clip_id === main?.id)
  if (!main || !r?.words?.length) return
  const ss = sentences(r.words)
  const step = Math.max(1, Math.ceil(ss.length / 60))
  const shown = ss.map((x, i) => ({ x, i })).filter((_, i) => i % step === 0)
  const mainIdx = g.sources.indexOf(main.id)
  const kept = new Set<number>()
  for (const p of g.parts.filter((x) => x.source === mainIdx && !x.cover)) shown.forEach(({ x }, i) => { if (x.from < p.to && x.to > p.from) kept.add(i) })
  shown.forEach(({ x }, i) => {
    feed.push({ step: 'select', kind: 'use', data: { items: [{ i, use: kept.has(i) ? 1 : 0 }] } })
    if (kept.has(i)) { const frame = frameAt(frames, main.id, x.from); if (frame) feed.push({ step: 'select', kind: 'frame', data: { frame } }) }
  })
  feed.push({ step: 'select', kind: 'log', data: { text: L(`${kept.size} von ${shown.length} Sätzen bleiben`, `${kept.size} of ${shown.length} sentences stay`, `Se quedan ${kept.size} de ${shown.length} frases`) } })
  // The pauses the cut leaves out between the stretches of the speaking clip.
  const own = g.parts.filter((x) => x.source === mainIdx && !x.cover).sort((a, b) => a.from - b.from)
  const gaps: [number, number][] = []
  for (let i = 1; i < own.length; i++) if (own[i].from - own[i - 1].to > 0.25) gaps.push([r2(own[i - 1].to), r2(own[i].from)])
  if (spec.pauses && gaps.length) {
    feed.push({ step: 'pauses', kind: 'gaps', data: { items: gaps.slice(0, 200) } })
    gaps.slice(0, 200).forEach((_, i) => feed.push({ step: 'pauses', kind: 'gap_cut', data: { i } }))
    feed.push({ step: 'pauses', kind: 'tighten', data: { removed: Math.round((Number(main.duration) - partsLength(g.parts)) * 10) / 10 } })
  }
}

/** The timeline of 1 video: every piece with the real picture of its moment, the voice under it, the captions line by line, the music level. */
function timelineEvents(g: OrderGroup, reads: Read[], frames: OrderFrames, spec: OrderSpec, music: Txt | null): Ev[] {
  const ev: Ev[] = []
  const duration = partsLength(g.parts)
  ev.push({ step: 'timeline', kind: 'timeline', data: { duration } })
  let at = 0
  for (const p of g.parts) {
    const dur = p.to - p.from, src = g.sources[p.cover ? p.cover.source : p.source]
    const frame = frameAt(frames, src, p.cover ? p.cover.from : p.from)
    ev.push({ step: 'timeline', kind: 'place', data: { lane: 'pic', at: r2(at), dur: r2(dur), frame, clip: src } })
    ev.push({ step: 'timeline', kind: 'place', data: { lane: 'voice', at: r2(at), dur: r2(dur) } })
    at += dur
  }
  if (spec.captions.length) {
    const words = wordsOnTimeline(g.parts.map((p) => ({ from: p.from, to: p.to, words: reads.find((x) => x.clip_id === g.sources[p.source])?.words ?? [] })))
    for (const line of lines(words, 5, 28).slice(0, 40)) ev.push({ step: 'timeline', kind: 'caption', data: { at: r2(line[0].t), text: line.map((w) => w.w).join(' ').slice(0, 80) } })
  }
  if (music) {
    ev.push({ step: 'music', kind: 'music', data: { name: music, example: false } })
    // The music comes in, sits low under the voice and goes out with the film.
    for (const [t, level] of [[0, 0.1], [0.6, 0.75], [1.2, 0.4], [Math.max(1.3, duration - 1.6), 0.4], [duration, 0.05]] as const) ev.push({ step: 'music', kind: 'mix_point', data: { t: r2(t), level } })
    ev.push({ step: 'music', kind: 'move', data: { from: 1.2, to: r2(Math.max(1.3, duration - 1.6)), db: -16, why: L('Unter der Stimme leiser', 'Lower under the voice', 'Más bajo bajo la voz') } })
  }
  return ev
}

/** Step 3: renders 1 version and lays it into the gallery. A failure stays on that version; the others go on. */
/**
 * Renders 1 version. Several run at once; the cutting table can follow only 1 timeline, so the lead render of each round (`after` is the
 * lead before it, null for the others) shows its cut piece by piece, the others report when they start, finish or fail.
 */
/** At most this many sheets of 12 pictures each are looked at: a picture every second up to a minute, further apart on longer films. */
const CHECK_SHEETS = 5
const CHECK_TARGET = -14

/** Where a picture or a graphic fills the frame, in seconds of the film: a still or a white graphic is meant there. */
function stillWindows(parts: CutPart[]) {
  const out: { from: number; to: number }[] = []
  let t = 0
  for (const p of parts) {
    const d = p.to - p.from
    if (p.graphic || (p.cover && p.cover.form !== 'circle')) out.push({ from: t, to: t + d })
    t += d
  }
  return out
}

const checkLine = (n: number, state: 'ok' | 'note' | 'serious'): Txt => state === 'serious'
  ? L('Selbstkontrolle: Dieses Video braucht dich', 'Self-check: this video needs you', 'Autocontrol: este video te necesita')
  : n === 0 ? L('Selbstkontrolle: alles in Ordnung', 'Self-check: all good', 'Autocontrol: todo en orden')
    : n === 1 ? L('Selbstkontrolle: 1 Auffälligkeit, sie steht im Bildplan', 'Self-check: 1 thing to look at, it is in the picture plan', 'Autocontrol: 1 observación, está en el plan de imágenes')
      : L(`Selbstkontrolle: ${n} Auffälligkeiten, sie stehen im Bildplan`, `Self-check: ${n} things to look at, they are in the picture plan`, `Autocontrol: ${n} observaciones, están en el plan de imágenes`)

/**
 * The director's check of 1 finished film: the measurements of the render turned into findings, and his look at the sheets of its pictures.
 * A look that fails leaves the measured part standing; nothing here is rendered again.
 */
async function checkFilm(c: {
  raw: unknown; sheets: { n: number; step: number; per: number; labels: boolean; pictures: number } | null; sheetPaths: string[]; lang: Lang; format: string; duration: number; lufs: number | null
  speech: boolean; music: boolean; captions: boolean; captionWords: number; title: string; blocks: boolean; missed: number[]; pictures: { from: number; to: number }[]
}, provider: AIProvider = new AnthropicProvider()) {
  const raw = rawCheckSchema.safeParse(c.raw)
  if (!raw.success) return null
  const measured = measuredFindings(raw.data, { lufs: c.lufs, target: CHECK_TARGET, speech: c.speech, music: c.music, captions: c.captions, captionLines: c.captionWords, blocks: c.blocks, missedBlocks: c.missed, pictures: c.pictures })
  let seen: CheckFinding[] | null = null, looked = 0
  // A film without sound or with a black picture is held back anyway; he looks at the others.
  if (c.sheets && c.sheets.n > 0) {
    try {
      const images = (await Promise.all(c.sheetPaths.slice(0, c.sheets.n).map((p) => thumbBase64(p)))).filter((b): b is string => !!b).map((base64) => ({ base64, mime: 'image/jpeg' as const }))
      if (images.length === c.sheets.n) {
        const step = c.sheets.step, how = c.sheets.labels
          ? `Every picture has its second of the video written in its top left corner; that label is not part of the video.`
          : `The first picture is second 0, every following picture is ${step} ${step === 1 ? 'second' : 'seconds'} later, counted on across the sheets (${c.sheets.per} pictures per sheet).`
        const meant = [
          `The video is ${Math.round(c.duration)} seconds long, format ${c.format}.`,
          c.captions ? 'Captions are burned into the picture; they are intended.' : 'No captions were ordered; a picture without text is intended.',
          c.title ? `In the first ${TITLE_SECONDS} seconds a title stands at the top of the picture ("${c.title.slice(0, 80)}"); it is intended.` : '',
          c.blocks ? 'In some places large words stand behind the head of the person speaking and are partly hidden by the head; that is the intended effect.' : '',
          c.pictures.length ? 'In some places a picture or a graphic fills the whole frame instead of the person speaking; that is intended.' : '',
        ].filter(Boolean).join(' ')
        const result = await provider.stream({ system: CHECK_SYSTEM, prompt: `${images.length} ${images.length === 1 ? 'sheet' : 'sheets'}. ${how}\n${meant}\nWrite every "text" in ${LANG_NAME[c.lang]}.`, images, maxTokens: 1200 }, () => {})
        seen = seenFindings(jsonOf(result.text), c.duration)
        if (seen) looked = c.sheets.pictures
      }
    } catch (e) { console.error('self check look failed', e instanceof Error ? e.message : 'unknown') }
  }
  const check = selfCheck({ measured, seen, looked, raw: raw.data, captions: c.captions, blocks: c.blocks })
  // "In order" is only said of a film whose length, sound and picture were all measured to the end; a finding is told either way.
  const whole = (['length', 'sound', 'picture'] as const).every((a) => check.areas.includes(a))
  return whole || check.findings.length ? check : null
}

export async function renderOutput(orderId: string, index: number, after: number | null = index - 1, again = false) {
  const o = await load(orderId)
  const out = o.outputs[index]
  // Cutting a version again after its pictures changed works on a finished order too; it does not report to the cutting table any more.
  if (!out || out.status !== 'queued' || !(o.status === 'running' || (again && o.status === 'done')) || !o.plan) return
  const lead = after !== null && !again
  const mark = (patch: Partial<OrderOutput>) => patchOutput(orderId, index, patch)
  await mark({ status: 'rendering' })
  const session = again ? null : o.cut_session_id
  const feed = cutFeed(o.user_id, session)
  try {
    const g = o.plan.groups.find((x) => videoKey(x) === videoKey(out))
    if (!g) throw new Error('plan_missing')
    const clips = await sourcesOf(o.user_id, g)
    if (clips.length !== g.sources.length) throw new Error('clip_missing')
    const reads = await readsOf(g.sources.filter((id) => !id.startsWith('x:')))
    // A new video of the order gets the table: its own timeline with its own pictures. Other formats of the same video keep the table as it is.
    const before = lead && after! >= 0 ? o.outputs[after!] : null
    if (before && videoKey(before) !== videoKey(out)) {
      feed.push({ step: 'timeline', kind: 'clear', data: { duration: partsLength(g.parts) } }, ...timelineEvents(g, reads, o.plan.frames ?? {}, o.spec, musicOf(o)))
    }
    feed.push({ step: 'check', kind: 'busy', data: { text: L(`${out.title} wird geschnitten`, `Cutting ${out.title}`, `Cortando ${out.title}`) } })
    const { width, height } = FORMATS[out.format]
    // A version narrower than its material is framed as the director chose; everything else fills the frame from the middle.
    const fits = clips.map((c, i) => fitFor({ width: Number(c.width), height: Number(c.height) }, { width, height }, g.crop.find((x) => x.clip === i)))
    // The captions spell a word the way a note on the video corrected it; what is heard and where it is cut stays the same.
    const heard = (id: string) => reads.find((r) => r.clip_id === id)?.words ?? []
    const words = wordsOnTimeline(g.parts.map((p) => { const id = g.sources[p.source]; return { from: p.from, to: p.to, words: spellWords(heard(id), fixesOf(g.cut?.plan, g.cut?.all.indexOf(id) ?? -1)) } }))
    const duration = partsLength(g.parts)
    // Under the title board of the first seconds no circle: it would sit behind the title.
    const parts = out.style && g.title ? clearUnderTitle(g.parts) : g.parts
    const { items, sfx } = graphicsAndSounds(parts)
    // The words behind the head where they are really said, never under the title board of the first seconds.
    let behind = behindOf(g, parts, (id) => reads.find((r) => r.clip_id === id)?.words ?? [], out.style && g.title ? TITLE_SECONDS : 0)
    const model = behind.length ? await mattingModel().catch((e) => { console.error('matting model missing', e instanceof Error ? e.message : 'unknown'); return null }) : null
    if (!model) behind = []
    // The words of a word block stand in the picture already: the running word leaves them out.
    const ass = out.style ? buildAss({ width, height, duration, words, style: out.style, title: g.title, mute: behindMute(behind) }) : ''
    const gfx = graphicsAss({ width, height, items })
    let music: { url: string; gain: number; windows?: MusicWindow[] } | undefined, musicLabel = ''
    if (o.spec.musicId) {
      const { data: track } = await db().from('music_tracks').select('name,file_path').eq('id', o.spec.musicId).eq('user_id', o.user_id).maybeSingle()
      if (track) { music = { url: await signed(track.file_path as string), gain: words.length ? 0.3 : 0.7, windows: musicWindows(parts, g.cut?.plan.keep ?? [], (i) => sentencePlace(g, i, heard)) }; musicLabel = String(track.name ?? '') }
    }
    const variantId = crypto.randomUUID()
    const filePath = `${o.user_id}/variant-${variantId}.mp4`, thumbPath = `${o.user_id}/variant-${variantId}-thumb.jpg`
    const [up, upThumb] = await Promise.all([filePath, thumbPath].map((path) => db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true })))
    if (up.error) throw up.error
    if (upThumb.error) throw upThumb.error
    const frames = session ? await cutUploads(o.user_id, session, Array.from({ length: 6 }, (_, i) => `o${index}-f${i}.jpg`)) : []
    // Every word gets its picture of the finished film, at a fixed place next to the video: the plan shows it for its sentence.
    const wordUploads = await Promise.all([...new Set(behind.flatMap((w) => w.lines.map((l) => l.at)))].map(async (at) => {
      const r = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(wordFrame(o.user_id, variantId, at), { upsert: true })
      if (r.error) throw r.error
      return { at, url: r.data.signedUrl }
    }))
    // The director looks at his finished film before he hands it over: its pictures go on a few sheets next to the video.
    const sheetPaths = Array.from({ length: CHECK_SHEETS }, (_, i) => `${o.user_id}/variant-${variantId}-check${i}.jpg`)
    const sheetUploads = (await Promise.all(sheetPaths.map((path) => db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true })))).map((r) => r.data?.signedUrl ?? null)
    const result = JSON.parse((await runMediaScript(orderRenderScript, {
      sources: await Promise.all(clips.map((c) => signed(c.file_path))), parts, width, height, fits, ass, gfx, sfx, look: true, fonts: captionFonts, music, speech: words.length > 0,
      upload: up.data.signedUrl, thumbUpload: upThumb.data.signedUrl, thumbAt: 1.2, frameUploads: frames.map((f) => f.url), behind, wordUploads,
      sheetUploads: sheetUploads.every((u) => u) ? sheetUploads : [],
    }, { vcpus: 4, timeout: 720000, ...(model ? { packages: [MATTING_RUNTIME], files: [{ path: 'matting.onnx', content: model }] } : {}), onLine: (line) => { if (lead && line.startsWith('@@')) try { reportRender(feed, JSON.parse(line.slice(2)) as RenderLine, out.title, g.parts.length, !!out.style) } catch { /* a broken line is skipped */ } } })).toString()) as { bytes: number; duration: number; lufs: number | null; words?: { at: number; text: string; role?: string; from: number; to: number; shown: boolean; why?: string }[]; check?: unknown; sheets?: { n: number; step: number; per: number; labels: boolean; pictures: number } | null }
    const shownWords = (result.words ?? []).filter((w) => w.shown).map((w) => ({ at: w.at, text: w.text, ...(w.role ? { role: w.role } : {}), from: w.from, to: w.to }))
    if (result.words?.some((w) => !w.shown)) console.error('words behind the head left out', result.words.filter((w) => !w.shown).map((w) => w.why).join(','))
    // A block the film couldn't set at all (nobody in the frame, no room above the head): the plan tells why it is missing there.
    const missed = [...new Map((result.words ?? []).filter((w) => !w.shown && !shownWords.some((x) => x.at === w.at)).map((w) => [w.at, w.why ?? 'error'])).entries()].map(([at, why]) => ({ at, why }))
    // His own check of the finished film: what was measured, and what he saw on the sheets. It never stops a video from arriving.
    const check = await checkFilm({
      raw: result.check, sheets: result.sheets ?? null, sheetPaths, lang: o.lang, format: out.format, duration: result.duration, lufs: result.lufs,
      speech: words.length > 0, music: !!music, captions: !!out.style, captionWords: words.length, title: out.style && g.title ? g.title : '',
      blocks: behind.length > 0, missed: missed.map((m) => m.at), pictures: stillWindows(parts),
    }).catch((e) => { console.error('self check failed', e instanceof Error ? e.message : 'unknown'); return null })
    // The sheets were only for his look.
    if (result.sheets?.n) await db().storage.from(MEDIA_BUCKET).remove(sheetPaths.slice(0, result.sheets.n)).catch(() => {})
    const subtitles = !out.style ? 'none' : ['cinema', 'quote', 'quiet', 'type', 'board'].includes(out.style) ? 'sentences' : 'words'
    const { error: ve } = await db().from('variants').insert({
      id: variantId, user_id: o.user_id, project_id: o.project_id, title: out.title, hook: g.title.slice(0, 80), format: formatOf(width, height), duration: result.duration, width, height, subtitles,
      music_id: music ? o.spec.musicId : null, music_label: musicLabel.slice(0, 120), plan: { order: o.id, output: out.key, parts: g.parts, ...(shownWords.length ? { words: shownWords } : {}), ...(missed.length ? { missed } : {}), ...(check ? { check } : {}) }, ...(again && out.variantId ? { replaces: out.variantId } : {}),
      source: 'render', status: 'new', file_path: filePath, thumbnail_path: thumbPath, content_type: 'video/mp4', byte_size: result.bytes,
    })
    if (ve) throw ve
    // The new cut takes the place of the old one in the gallery; the old one stays as history, out of sight.
    if (again && out.variantId) await db().from('variants').update({ archived_at: new Date().toISOString() }).eq('id', out.variantId).eq('user_id', o.user_id)
    await mark({ status: 'ready', variantId, duration: result.duration, changed: false })
    feed.push(
      ...(lead && frames.length ? [{ step: 'check' as const, kind: 'sheet', data: { frames: frames.map((f) => f.path) } }] : []),
      ...(lead && result.lufs !== null ? [{ step: 'check' as const, kind: 'loudness', data: { lufs: result.lufs, target: -14 } }] : []),
      ...(lead && check ? [{ step: 'check' as const, kind: 'log', data: { text: checkLine(check.findings.length, checkState(check)) } }] : []),
      { step: 'deliver', kind: 'deliver', data: { variantId, title: out.title, duration: result.duration, format: out.format, frame: frames[0]?.path ?? null } },
      { step: 'deliver', kind: 'log', data: { text: L(`${out.title} liegt in der Galerie`, `${out.title} is in the gallery`, `${out.title} está en la galería`) } },
    )
    await feed.drain()
  } catch (e) {
    console.error('order version failed', e instanceof Error ? e.message : 'unknown')
    await mark({ status: 'failed', error: code(e, 'render_failed') }).catch(() => {})
    feed.push({ step: 'check', kind: 'log', data: { text: L(`${out.title} ist nicht gelungen`, `${out.title} failed`, `${out.title} no salió`) } })
    await feed.drain().catch(() => {})
  }
}

type RenderLine = { k: 'loaded' | 'part' | 'joined' | 'finish' | 'burn' | 'mixed' | 'uploaded' | 'behind'; i?: number; t?: number; n?: number; caps?: boolean; music?: boolean }

/** The picture of 1 word behind the head as the finished film shows it, next to the video it belongs to. */
export const wordFrame = (userId: string, variantId: string, at: number) => `${userId}/variant-${variantId}-w${at}.jpg`

/** Where a kept sentence of a video is said: which of its sources, and from which second to which. */
function sentencePlace(g: OrderGroup, at: number, wordsOf: (clipId: string) => Word[]) {
  const k = g.cut?.plan.keep[at]
  if (!k) return null
  const id = g.cut!.all[k.clip], source = g.sources.indexOf(id), s = sentences(wordsOf(id))[k.s]
  return source >= 0 && s ? { source, from: s.from, to: s.to } : null
}

/** The words behind the head of 1 video, where they stand in this cut: each found in its own sentence. */
export function behindOf(g: OrderGroup, parts: CutPart[], wordsOf: (clipId: string) => Word[], after = 0): BehindWindow[] {
  const plan = g.cut?.plan
  if (!plan?.behind?.length) return []
  return behindWindows(parts, plan.behind, (at) => (plan.keep[at]?.off ? null : sentencePlace(g, at, wordsOf)), (source) => wordsOf(g.sources[source]), after)
}

/** The model that cuts the person out, as the platform carries it; a changed or broken file is not used. */
async function mattingModel(): Promise<Buffer> {
  const file = await readFile(join(process.cwd(), MATTING_MODEL.file))
  if (createHash('sha256').update(file).digest('hex') !== MATTING_MODEL.sha256) throw new Error('matting_model_changed')
  return file
}
/** Every line the render prints while it works goes onto the table: each piece the moment it is cut, then the captions, the sound, the upload. */
function reportRender(feed: Feed, m: RenderLine, title: string, pieces: number, caps: boolean) {
  if (m.k === 'loaded') feed.push({ step: 'check', kind: 'log', data: { text: L(`Material für ${title} geladen`, `Material for ${title} loaded`, `Material para ${title} cargado`) } })
  else if (m.k === 'part' && typeof m.i === 'number') feed.push({ step: 'check', kind: 'cut_part', data: { index: m.i } })
  else if (m.k === 'burn' && typeof m.t === 'number') feed.push({ step: 'check', kind: 'burn', data: { t: m.t, caps } })
  else if (m.k === 'joined') feed.push({ step: 'check', kind: 'log', data: { text: L(`${pieces} Stücke aneinandergesetzt`, `${pieces} pieces joined`, `${pieces} trozos unidos`) } })
  else if (m.k === 'finish') {
    if (m.caps) feed.push({ step: 'check', kind: 'busy', data: { text: L('Untertitel werden eingebrannt', 'Burning in the captions', 'Grabando los subtítulos') } })
    if (m.music) feed.push({ step: 'music', kind: 'log', data: { text: L('Musik geht unter die Stimme', 'Music goes under the voice', 'La música va bajo la voz') } })
  } else if (m.k === 'mixed') feed.push({ step: 'check', kind: 'log', data: { text: L('Bild und Ton fertig, Lautstärke für die Plattformen eingestellt', 'Picture and sound done, loudness set for the platforms', 'Imagen y sonido listos, volumen ajustado para las plataformas') } })
  else if (m.k === 'behind' && typeof m.n === 'number' && m.n > 0) feed.push({ step: 'check', kind: 'log', data: { text: L(`${m.n === 1 ? '1 Wort' : `${m.n} Wörter`} hinter den Kopf gelegt`, `${m.n === 1 ? '1 word' : `${m.n} words`} laid behind the head`, `${m.n === 1 ? '1 palabra' : `${m.n} palabras`} detrás de la cabeza`) } })
  else if (m.k === 'uploaded') feed.push({ step: 'check', kind: 'busy', data: { text: L(`${title} wird geprüft`, `Checking ${title}`, `Revisando ${title}`) } })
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
