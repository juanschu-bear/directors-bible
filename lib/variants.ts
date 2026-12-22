import 'server-only'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { getProjectId } from './projects'
import { MEDIA_BUCKET, signedMediaUrl } from './media'
import { validClipHeader } from './direct-upload-validation'
import type { Json } from './supabase/database.types'
import { accountClient } from './elevenlabs/account'
import { withPlan } from './orders/bildplan'
import { readCheck } from './orders/check'
import { checkState } from './orders/check-shared'
import { ElevenError } from './elevenlabs/client'
import {
  clipRequest, fixNote, folderName, takeRequest, formatOf, musicRequest, musicTypes, postedEntry, thumbTypes, validMusicHeader, variantRequest, videoTypes,
  type PostedEntry,
} from './variants-validation'

type Db = ReturnType<typeof adminClient>
type Source = 'claude' | 'upload' | 'render'

async function ownProject(db: Db, userId: string, projectId: string) {
  const { data, error } = await db.from('projects').select('id,title').eq('id', projectId).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!data) throw new Error('not_found')
  return data
}
async function uploadLink(db: Db, path: string) {
  const signed = await db.storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: false })
  if (signed.error) throw signed.error
  return { path, token: signed.data.token, signedUrl: signed.data.signedUrl }
}
async function firstBytes(db: Db, path: string, count: number) {
  const signed = await db.storage.from(MEDIA_BUCKET).createSignedUrl(path, 120)
  if (signed.error) throw signed.error
  const response = await fetch(signed.data.signedUrl, { headers: { Range: `bytes=0-${count - 1}` }, cache: 'no-store' })
  if (!response.ok) throw new Error('media_read_failed')
  // Refuse an origin which ignores Range instead of loading a whole film into the function.
  if (response.status !== 206) { await response.body?.cancel(); throw new Error('range_not_supported') }
  return new Uint8Array(await response.arrayBuffer())
}

/* ---------- versions ---------- */

/** Step 1 of a delivery: the version is written down and gets 1 upload link for the film and 1 for its preview image. */
export async function beginVariant(userId: string, source: Source, input: unknown) {
  const v = variantRequest.parse(input)
  const db = adminClient()
  await ownProject(db, userId, v.projectId)
  if (v.musicId) {
    const { data, error } = await db.from('music_tracks').select('id').eq('id', v.musicId).eq('user_id', userId).eq('project_id', v.projectId).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('not_found')
  }
  if (v.replaces) {
    const { data, error } = await db.from('variants').select('id').eq('id', v.replaces).eq('user_id', userId).eq('project_id', v.projectId).is('archived_at', null).maybeSingle()
    if (error) throw error
    if (!data) throw new Error('not_found')
  }
  const id = crypto.randomUUID()
  const filePath = `${userId}/variant-${id}.${videoTypes[v.contentType]}`
  const thumbPath = v.thumbType ? `${userId}/variant-${id}-thumb.${thumbTypes[v.thumbType]}` : null
  const { error } = await db.from('variants').insert({
    id, user_id: userId, project_id: v.projectId, title: v.title, hook: v.hook, format: formatOf(v.width, v.height), duration: v.duration, width: v.width, height: v.height,
    subtitles: v.subtitles, music_id: v.musicId ?? null, music_label: v.musicLabel, plan: v.plan as Json, source, replaces: v.replaces ?? null,
    file_path: filePath, thumbnail_path: thumbPath, content_type: v.contentType, byte_size: v.size,
  })
  if (error) throw error
  return { id, bucket: MEDIA_BUCKET, video: await uploadLink(db, filePath), thumb: thumbPath ? await uploadLink(db, thumbPath) : null }
}

/** Step 2: the film has arrived. It is checked, and only then does the version show up in the gallery. */
export async function completeVariant(userId: string, id: string) {
  const db = adminClient()
  const { data: row, error } = await db.from('variants').select('*').eq('id', z.uuid().parse(id)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('not_found')
  if (row.status !== 'uploading') return { id: row.id, status: row.status }
  const info = await db.storage.from(MEDIA_BUCKET).info(row.file_path)
  if (info.error) throw new Error('upload_missing')
  if (info.data.size !== row.byte_size) throw new Error('upload_metadata_mismatch')
  if (!validClipHeader(await firstBytes(db, row.file_path, 64), row.content_type)) throw new Error('invalid_clip')
  let thumb = row.thumbnail_path
  if (thumb) {
    const t = await db.storage.from(MEDIA_BUCKET).info(thumb)
    if (t.error) thumb = null
  }
  let fixed: string | null = null
  if (row.replaces) {
    // A corrected version takes the place of the one it corrects; the old one stays as history, out of sight.
    const { data: old, error: oe } = await db.from('variants').update({ archived_at: new Date().toISOString() }).eq('id', row.replaces).eq('user_id', userId).select('fix_note').maybeSingle()
    if (oe) throw oe
    fixed = old?.fix_note ?? null
  }
  const saved = await db.from('variants').update({ status: 'new', thumbnail_path: thumb, fixed_note: fixed, updated_at: new Date().toISOString() }).eq('id', row.id)
  if (saved.error) throw saved.error
  return { id: row.id, status: 'new' }
}

function checkOf(plan: unknown) {
  const c = readCheck((plan as { check?: unknown } | null)?.check)
  return c ? { state: checkState(c), n: c.findings.length } : null
}

export async function listVariants(projectId?: string) {
  const { supabase, userId } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('variants').select('*').eq('project_id', id).is('archived_at', null).neq('status', 'uploading').order('created_at', { ascending: false })
  if (error) throw error
  const planned = await withPlan(userId, data.filter((v) => v.source === 'render'))
  return Promise.all(data.map(async (v) => ({
    id: v.id, title: v.title, hook: v.hook, format: v.format as '16:9' | '9:16' | '1:1', duration: Number(v.duration), subtitles: v.subtitles, musicLabel: v.music_label,
    source: v.source, status: v.status as 'new' | 'approved' | 'fix' | 'posted', fixNote: v.fix_note, fixedNote: v.fixed_note,
    posted: (Array.isArray(v.posted) ? v.posted : []) as unknown as PostedEntry[], createdAt: v.created_at,
    url: await signedMediaUrl(v.file_path, 3600), thumbUrl: await signedMediaUrl(v.thumbnail_path, 3600),
    // A version the director cut has a picture plan that can be opened and changed, once its cut is stored sentence by sentence.
    bildplan: planned.has(v.id),
    // What the director found when he checked his finished film: in order, things to look at, or a fault that needs the user.
    check: checkOf(v.plan),
  })))
}
export type GalleryVariant = Awaited<ReturnType<typeof listVariants>>[number]

async function ownVariant(id: string) {
  const { userId } = await requireUser()
  const db = adminClient()
  const { data, error } = await db.from('variants').select('*').eq('id', z.uuid().parse(id)).eq('user_id', userId).is('archived_at', null).neq('status', 'uploading').maybeSingle()
  if (error) throw error
  if (!data) throw new Error('not_found')
  return { db, userId, row: data }
}
const touch = () => ({ updated_at: new Date().toISOString() })
export async function approveVariant(id: string) {
  const { db, row } = await ownVariant(id)
  const { error } = await db.from('variants').update({ status: 'approved', fix_note: null, ...touch() }).eq('id', row.id)
  if (error) throw error
}
export async function requestFix(id: string, note: string) {
  const { db, row } = await ownVariant(id)
  const { error } = await db.from('variants').update({ status: 'fix', fix_note: fixNote.parse(note), ...touch() }).eq('id', row.id)
  if (error) throw error
}
export async function withdrawFix(id: string) {
  const { db, row } = await ownVariant(id)
  if (row.status !== 'fix') return
  const { error } = await db.from('variants').update({ status: 'new', fix_note: null, ...touch() }).eq('id', row.id)
  if (error) throw error
}
export async function markPosted(id: string, entry: unknown) {
  const { db, row } = await ownVariant(id)
  const posted = [...(Array.isArray(row.posted) ? row.posted : []), { ...postedEntry.parse(entry), at: new Date().toISOString() }]
  const { error } = await db.from('variants').update({ status: 'posted', posted: posted as Json, ...touch() }).eq('id', row.id)
  if (error) throw error
}
export async function archiveVariant(id: string) {
  const { db, row } = await ownVariant(id)
  const { error } = await db.from('variants').update({ archived_at: new Date().toISOString() }).eq('id', row.id)
  if (error) throw error
}

/* ---------- music ---------- */

export async function beginMusic(userId: string, input: unknown) {
  const m = musicRequest.parse(input)
  const db = adminClient()
  await ownProject(db, userId, m.projectId)
  const id = crypto.randomUUID()
  const path = `${userId}/music-${id}.${musicTypes[m.contentType]}`
  const { error } = await db.from('music_tracks').insert({ id, user_id: userId, project_id: m.projectId, name: m.name, file_path: path, content_type: m.contentType, byte_size: m.size, duration: m.duration ?? null })
  if (error) throw error
  return { id, bucket: MEDIA_BUCKET, ...(await uploadLink(db, path)) }
}
export async function completeMusic(userId: string, id: string) {
  const db = adminClient()
  const { data: row, error } = await db.from('music_tracks').select('*').eq('id', z.uuid().parse(id)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('not_found')
  if (row.status === 'ready') return { id: row.id }
  const info = await db.storage.from(MEDIA_BUCKET).info(row.file_path)
  if (info.error) throw new Error('upload_missing')
  if (info.data.size !== row.byte_size) throw new Error('upload_metadata_mismatch')
  if (!validMusicHeader(await firstBytes(db, row.file_path, 16), row.content_type as keyof typeof musicTypes)) throw new Error('invalid_audio')
  const saved = await db.from('music_tracks').update({ status: 'ready' }).eq('id', row.id)
  if (saved.error) throw saved.error
  return { id: row.id }
}
export async function listMusic(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('music_tracks').select('*').eq('project_id', id).eq('status', 'ready').is('archived_at', null).order('created_at')
  if (error) throw error
  return Promise.all(data.map(async (m) => ({ id: m.id, name: m.name, duration: m.duration === null ? null : Number(m.duration), url: await signedMediaUrl(m.file_path, 3600) })))
}
export async function archiveMusic(id: string) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('music_tracks').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}

/* ---------- clips brought in from outside ---------- */

/** An upload that never finished leaves a row and maybe a file. After 1 day nobody is still sending it. */
const STALE_UPLOAD_MS = 24 * 60 * 60 * 1000
type Unfinished = { id: string; file_path: string; thumbnail_path: string | null }
/**
 * Takes unfinished uploads out of play in 1 step: marking them archived while they are still not ready.
 * Finishing a clip only counts while it is not archived, so finishing and clearing can never both win.
 */
async function claimUploads(db: Db, userId: string, ids: string[]): Promise<Unfinished[]> {
  if (!ids.length) return []
  const { data, error } = await db.from('source_clips').update({ archived_at: new Date().toISOString() }).in('id', ids).eq('user_id', userId).neq('status', 'ready').select('id,file_path,thumbnail_path')
  if (error) throw error
  return data
}
/** Deletes the files of claimed uploads, then their rows. If the storage refuses, the rows stay for the next sweep. */
async function dropUploads(db: Db, rows: Unfinished[]) {
  if (!rows.length) return
  const files = rows.flatMap((r) => [r.file_path, r.thumbnail_path].filter((x): x is string => !!x))
  // A file that never arrived simply isn't there: the storage answers without an error, and the row can go.
  const removed = await db.storage.from(MEDIA_BUCKET).remove(files)
  if (removed.error) { console.error('upload cleanup kept for later', removed.error.message); return }
  const { error } = await db.from('source_clips').delete().in('id', rows.map((r) => r.id)).neq('status', 'ready')
  if (error) throw error
}
/** Clears this person's uploads that were left unfinished, and ones whose cleanup the storage refused before. */
async function sweepUploads(db: Db, userId: string) {
  const stale = new Date(Date.now() - STALE_UPLOAD_MS).toISOString()
  const { data, error } = await db.from('source_clips').select('id').eq('user_id', userId).neq('status', 'ready').or(`created_at.lt."${stale}",archived_at.not.is.null`).limit(50)
  if (error) throw error
  await dropUploads(db, await claimUploads(db, userId, data.map((r) => r.id)))
}
/** Removes an upload that was stopped or failed. A finished clip stays; this never touches it. */
export async function discardClip(userId: string, id: string) {
  const db = adminClient()
  const rows = await claimUploads(db, userId, [z.uuid().parse(id)])
  await dropUploads(db, rows)
  return { id, discarded: rows.length > 0 }
}
/** A fresh key for an upload still running: signed links last 2 hours, a big file on slow internet takes longer. */
export async function renewClipLink(userId: string, id: string) {
  const db = adminClient()
  const { data, error } = await db.from('source_clips').select('id,file_path,status,archived_at').eq('id', z.uuid().parse(id)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!data || data.archived_at) throw new Error('not_found')
  if (data.status === 'ready') throw new Error('already_ready')
  return { id, video: await uploadLink(db, data.file_path) }
}

export async function beginClip(userId: string, input: unknown) {
  const c = clipRequest.parse(input)
  const db = adminClient()
  await ownProject(db, userId, c.projectId)
  await sweepUploads(db, userId).catch((e) => console.error('upload sweep failed', e instanceof Error ? e.message : 'unknown'))
  const id = crypto.randomUUID()
  const filePath = `${userId}/source-${id}.${videoTypes[c.contentType]}`
  const thumbPath = c.thumbType ? `${userId}/source-${id}-thumb.${thumbTypes[c.thumbType]}` : null
  const { error } = await db.from('source_clips').insert({ id, user_id: userId, project_id: c.projectId, name: c.name, ...(c.folder ? { folder: c.folder } : {}), file_path: filePath, thumbnail_path: thumbPath, content_type: c.contentType, byte_size: c.size, duration: c.duration, width: c.width, height: c.height })
  if (error) throw error
  return { id, bucket: MEDIA_BUCKET, video: await uploadLink(db, filePath), thumb: thumbPath ? await uploadLink(db, thumbPath) : null }
}
export async function completeClip(userId: string, id: string) {
  const db = adminClient()
  const { data: row, error } = await db.from('source_clips').select('*').eq('id', z.uuid().parse(id)).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!row) throw new Error('not_found')
  if (row.status === 'ready') return { id: row.id }
  const info = await db.storage.from(MEDIA_BUCKET).info(row.file_path)
  if (info.error) throw new Error('upload_missing')
  if (info.data.size !== row.byte_size) throw new Error('upload_metadata_mismatch')
  if (!validClipHeader(await firstBytes(db, row.file_path, 64), row.content_type)) throw new Error('invalid_clip')
  let thumb = row.thumbnail_path
  if (thumb && (await db.storage.from(MEDIA_BUCKET).info(thumb)).error) thumb = null
  // Only a clip nobody is clearing can become ready; a cleared upload stays cleared.
  const saved = await db.from('source_clips').update({ status: 'ready', thumbnail_path: thumb }).eq('id', row.id).neq('status', 'ready').is('archived_at', null).select('id')
  if (saved.error) throw saved.error
  if (!saved.data.length) {
    // A second finish of the same clip found it ready already; a cleared upload is gone.
    const again = await db.from('source_clips').select('status,archived_at').eq('id', row.id).maybeSingle()
    if (again.data?.status === 'ready' && !again.data.archived_at) return { id: row.id }
    throw new Error('not_found')
  }
  return { id: row.id }
}
export async function listClips(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('source_clips').select('*').eq('project_id', id).eq('status', 'ready').is('archived_at', null).order('folder').order('name')
  if (error) throw error
  return Promise.all(data.map(async (c) => ({ id: c.id, name: c.name, folder: c.folder, duration: Number(c.duration), width: c.width, height: c.height, url: await signedMediaUrl(c.file_path, 3600), thumbUrl: await signedMediaUrl(c.thumbnail_path, 3600) })))
}
export async function archiveClip(id: string) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('source_clips').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}

/** Gives a folder of a project a new name; an empty new name takes its clips and takes back out of the folder. */
export async function renameFolder(projectId: string, from: string, to: string) {
  const { userId } = await requireUser()
  const db = adminClient()
  const project = await ownProject(db, userId, z.uuid().parse(projectId))
  const next = folderName.parse(to)
  for (const table of ['source_clips', 'voice_takes'] as const) {
    const { error } = await db.from(table).update({ folder: next }).eq('project_id', project.id).eq('user_id', userId).eq('folder', folderName.parse(from))
    if (error) throw error
  }
}

/* ---------- spoken takes from the voice studio ---------- */

/** Speaks a text with a voice of the user's own account and keeps the recording as material of the project. */
export async function speakTake(input: unknown) {
  const v = takeRequest.parse(input)
  const { userId } = await requireUser()
  const db = adminClient()
  await ownProject(db, userId, v.projectId)
  const audio = await (await accountClient(userId)).speak(v.voiceId, v.text, v.model)
  const id = crypto.randomUUID()
  const filePath = `${userId}/take-${id}.mp3`
  const saved = await db.storage.from(MEDIA_BUCKET).upload(filePath, audio, { contentType: 'audio/mpeg', upsert: false })
  if (saved.error) throw saved.error
  const { error } = await db.from('voice_takes').insert({ id, user_id: userId, project_id: v.projectId, folder: v.folder, voice_id: v.voiceId, voice_name: v.voiceName, model: v.model, text: v.text, file_path: filePath, byte_size: audio.length })
  if (error) { await db.storage.from(MEDIA_BUCKET).remove([filePath]); throw error }
  return { id }
}
export async function listTakes(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('voice_takes').select('*').eq('project_id', id).is('archived_at', null).order('created_at', { ascending: false })
  if (error) throw error
  return Promise.all(data.map(async (t) => ({ id: t.id, folder: t.folder, voice: t.voice_name, model: t.model, text: t.text, createdAt: t.created_at, url: await signedMediaUrl(t.file_path, 3600) })))
}
export async function archiveTake(id: string) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('voice_takes').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}
/** Voices and models of the user's own voice account, or null while no account is connected. */
export async function studioOptions() {
  const { userId } = await requireUser()
  try {
    const client = await accountClient(userId)
    const [voices, models] = await Promise.all([client.voices(), client.models()])
    return { voices: voices.map((v) => ({ id: v.voiceId, name: v.name, previewUrl: v.previewUrl })), models }
  } catch (e) {
    if (e instanceof ElevenError) return { error: e.code }
    throw e
  }
}

/* ---------- material ---------- */

/** What a project has ready for cutting, as counts. */
export async function materialSummary(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data: project, error: pe } = await supabase.from('projects').select('id,title').eq('id', id).single()
  if (pe) throw pe
  const { data: shots, error } = await supabase.from('shots').select('id,vo,tries(kind,decision)').eq('project_id', id).is('archived_at', null)
  if (error) throw error
  const { data: blocks, error: be } = await supabase.from('video_blocks').select('id,tries(kind,decision)').eq('project_id', id).is('archived_at', null)
  if (be) throw be
  const { data: lines, error: ne } = await supabase.from('narration_lines').select('id,tries(kind,decision)').eq('project_id', id)
  if (ne) throw ne
  const approved = (rows: { tries: { kind: string; decision: string | null }[] }[], kind: string) => rows.filter((r) => r.tries.some((t) => t.kind === kind && t.decision === 'approved')).length
  const { count, error: me } = await supabase.from('music_tracks').select('id', { count: 'exact', head: true }).eq('project_id', id).eq('status', 'ready').is('archived_at', null)
  if (me) throw me
  const { count: own, error: ce } = await supabase.from('source_clips').select('id', { count: 'exact', head: true }).eq('project_id', id).eq('status', 'ready').is('archived_at', null)
  if (ce) throw ce
  return { projectId: project.id, project: project.title, clips: approved(shots, 'clip') + approved(blocks, 'clip') + (own ?? 0), voices: approved(shots, 'voice'), narration: approved(lines, 'narration'), music: count ?? 0 }
}

/** Everything the editor needs to cut, with links that work without signing in for 1 hour. */
export async function editorMaterial(userId: string, projectId: string) {
  const db = adminClient()
  const project = await ownProject(db, userId, z.uuid().parse(projectId))
  const sign = async (path: string | null) => {
    if (!path || !path.startsWith(`${userId}/`)) return null
    const s = await db.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600)
    if (s.error) throw s.error
    return s.data.signedUrl
  }
  const { data: shots, error } = await db.from('shots').select('id,no,dur,vo,desc').eq('project_id', project.id).eq('user_id', userId).is('archived_at', null).order('no')
  if (error) throw error
  const { data: blocks, error: be } = await db.from('video_blocks').select('id,shot_from,shot_to').eq('project_id', project.id).eq('user_id', userId).is('archived_at', null).order('position')
  if (be) throw be
  const { data: lines, error: ne } = await db.from('narration_lines').select('id,position,shot_from,shot_to,text').eq('project_id', project.id).eq('user_id', userId).order('position')
  if (ne) throw ne
  const { data: tries, error: te } = await db.from('tries').select('id,kind,shot_id,block_id,narration_line_id,file_path,check_details,created_at').eq('user_id', userId).eq('decision', 'approved').in('kind', ['clip', 'voice', 'narration']).order('created_at', { ascending: false })
  if (te) throw te
  const duration = (d: Json | null) => (d && typeof d === 'object' && !Array.isArray(d) && typeof d.duration === 'number' ? d.duration : null)
  const clips = []
  const voices = []
  const narration = []
  for (const t of tries) {
    const shot = shots.find((s) => s.id === t.shot_id)
    const block = blocks.find((b) => b.id === t.block_id)
    const line = lines.find((l) => l.id === t.narration_line_id)
    if (t.kind === 'clip' && (shot || block)) clips.push({ id: t.id, shots: shot ? [shot.no, shot.no] : [block!.shot_from, block!.shot_to], description: shot?.desc ?? null, duration: duration(t.check_details), url: await sign(t.file_path) })
    else if (t.kind === 'voice' && shot) voices.push({ id: t.id, shot: shot.no, text: shot.vo, url: await sign(t.file_path) })
    else if (t.kind === 'narration' && line) narration.push({ id: t.id, line: line.id, position: line.position, shots: [line.shot_from, line.shot_to], text: line.text, url: await sign(t.file_path) })
  }
  clips.sort((a, b) => a.shots[0] - b.shots[0])
  voices.sort((a, b) => a.shot - b.shot)
  narration.sort((a, b) => a.position - b.position)
  const { data: own, error: oe } = await db.from('source_clips').select('id,name,duration,width,height,file_path').eq('project_id', project.id).eq('user_id', userId).eq('status', 'ready').is('archived_at', null).order('name')
  if (oe) throw oe
  const { data: music, error: me } = await db.from('music_tracks').select('id,name,duration,file_path').eq('project_id', project.id).eq('user_id', userId).eq('status', 'ready').is('archived_at', null).order('created_at')
  if (me) throw me
  const { data: open, error: ve } = await db.from('variants').select('id,title,hook,format,duration,width,height,subtitles,music_id,music_label,plan,fix_note,file_path').eq('project_id', project.id).eq('user_id', userId).eq('status', 'fix').is('archived_at', null).order('updated_at')
  if (ve) throw ve
  return {
    project,
    clips, voices, narration,
    uploads: await Promise.all(own.map(async ({ file_path, ...c }) => ({ ...c, duration: Number(c.duration), url: await sign(file_path) }))),
    music: await Promise.all(music.map(async (m) => ({ id: m.id, name: m.name, duration: m.duration === null ? null : Number(m.duration), url: await sign(m.file_path) }))),
    fixes: await Promise.all(open.map(async ({ file_path, fix_note, ...v }) => ({ ...v, note: fix_note, url: await sign(file_path) }))),
  }
}
export async function editorProjects(userId: string) {
  const { data, error } = await adminClient().from('projects').select('id,title,aspect_ratio,target_length').eq('user_id', userId).is('archived_at', null).order('created_at')
  if (error) throw error
  return data
}
