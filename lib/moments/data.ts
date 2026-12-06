import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { start } from 'workflow/api'
import { z } from 'zod'
import { requireUser } from '../auth'
import { adminClient } from '../supabase/admin'
import { signedMediaUrl } from '../media'
import { readClipMoments } from '../../workflows/moments'
import type { Measures, Moment, Reading, ReadingStatus, Word } from './shared'

// The table is newer than the generated types, so it is addressed without them.
const table = (db: unknown) => (db as SupabaseClient).from('clip_readings')
/** A reading that has said nothing for this long has died somewhere and is shown as failed, so it can be started again. */
const SILENT_AFTER_MS = 15 * 60 * 1000
type Row = { id: string; clip_id: string; status: ReadingStatus; error: string | null; summary: string; language: string; words: Word[]; measures: Measures | null; moments: Moment[]; updated_at: string }

function shape(r: Row): Reading {
  const busy = r.status === 'queued' || r.status === 'reading'
  const dead = busy && Date.now() - Date.parse(r.updated_at) > SILENT_AFTER_MS
  return {
    status: dead ? 'failed' : r.status, error: dead ? 'reading_timed_out' : r.error, summary: r.summary, language: r.language,
    words: Array.isArray(r.words) ? r.words : [], measures: r.measures, moments: Array.isArray(r.moments) ? r.moments : [], updatedAt: r.updated_at,
  }
}

/**
 * Starts reading 1 clip, or reads it again. A reading that is still running is left alone.
 * Called when an upload has finished and from the buttons on the material page.
 */
export async function startReading(userId: string, clipId: string, lang: 'de' | 'en' | 'es', o: { onlyNew?: boolean } = {}) {
  const db = adminClient()
  const { data: clip, error } = await db.from('source_clips').select('id,project_id').eq('id', z.uuid().parse(clipId)).eq('user_id', userId).eq('status', 'ready').is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!clip) throw new Error('not_found')
  const { data: old, error: oe } = await table(db).select('id,status,updated_at').eq('clip_id', clip.id).maybeSingle()
  if (oe) throw oe
  // After an upload only a clip that was never read is started, so finishing an upload twice costs nothing.
  if (old && o.onlyNew) return old.id as string
  if (old && (old.status === 'queued' || old.status === 'reading') && Date.now() - Date.parse(old.updated_at) < SILENT_AFTER_MS) return old.id as string
  const fresh = { user_id: userId, project_id: clip.project_id, clip_id: clip.id, status: 'queued', error: null, lang, summary: '', words: [], measures: null, moments: [], model: null, input_tokens: null, output_tokens: null, transcript_seconds: null, workflow_id: null, updated_at: new Date().toISOString() }
  // Only the request that claims the row starts a run: the update holds only while the row is exactly as it was read, the insert only while there is none (1 reading per clip). 2 tabs pressing at once start 1 paid run, not 2.
  const { data: claimed, error: se } = old
    ? await table(db).update(fresh).eq('id', old.id).eq('status', old.status).eq('updated_at', old.updated_at).select('id')
    : await table(db).upsert(fresh, { onConflict: 'clip_id', ignoreDuplicates: true }).select('id')
  if (se) throw se
  if (!claimed || claimed.length !== 1) {
    const { data: now } = await table(db).select('id').eq('clip_id', clip.id).maybeSingle()
    return (now?.id as string | undefined) ?? null
  }
  const id = claimed[0].id as string
  try {
    const run = await start(readClipMoments, [id])
    await table(db).update({ workflow_id: run.runId }).eq('id', id)
  } catch {
    await table(db).update({ status: 'failed', error: 'dispatch_failed' }).eq('id', id)
    throw new Error('reading_dispatch_failed')
  }
  return id
}

/** Starts reading every clip of a project that has never been read. */
export async function startUnread(userId: string, projectId: string, lang: 'de' | 'en' | 'es') {
  const db = adminClient()
  const { data: clips, error } = await db.from('source_clips').select('id').eq('project_id', z.uuid().parse(projectId)).eq('user_id', userId).eq('status', 'ready').is('archived_at', null)
  if (error) throw error
  const { data: read, error: re } = await table(db).select('clip_id').eq('project_id', projectId)
  if (re) throw re
  const done = new Set((read ?? []).map((r) => r.clip_id as string))
  const todo = clips.filter((c) => !done.has(c.id))
  for (const c of todo) await startReading(userId, c.id, lang)
  return todo.length
}

/** The state of every reading of a project, for the clip cards: no transcript, no measurements. */
export async function readingsOf(projectId: string): Promise<Map<string, Pick<Reading, 'status' | 'moments'>>> {
  const { supabase } = await requireUser()
  const { data, error } = await table(supabase).select('clip_id,status,error,moments,updated_at,summary,language').eq('project_id', projectId)
  // Until the migration has run there are simply no readings.
  if (error) return new Map()
  return new Map((data as unknown as Row[]).map((r) => { const s = shape({ ...r, words: [], measures: null }); return [r.clip_id, { status: s.status, moments: s.moments }] }))
}

/** 1 clip with its whole reading, for the clip's own page. Null when the clip is not the signed-in user's. */
export async function clipWithReading(clipId: string) {
  if (!z.uuid().safeParse(clipId).success) return null
  const { supabase } = await requireUser()
  const { data: c, error } = await supabase.from('source_clips').select('id,project_id,name,folder,duration,width,height,file_path,thumbnail_path').eq('id', clipId).eq('status', 'ready').is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!c) return null
  const { data: r } = await table(supabase).select('id,clip_id,status,error,summary,language,words,measures,moments,updated_at').eq('clip_id', c.id).maybeSingle()
  return {
    clip: { id: c.id, projectId: c.project_id, name: c.name, folder: c.folder ?? '', duration: Number(c.duration), width: c.width, height: c.height, url: await signedMediaUrl(c.file_path, 3600), thumbUrl: await signedMediaUrl(c.thumbnail_path, 3600) },
    reading: r ? shape(r as unknown as Row) : null,
  }
}
