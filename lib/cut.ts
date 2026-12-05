import 'server-only'
import { z } from 'zod'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { MEDIA_BUCKET, signedMediaUrl } from './media'
import { CUT_STEPS, framePaths, mapFrames, type CutEvent, type CutStep } from './cut-events'

/** A cut that has been silent this long is no longer shown as running, whatever its status says. */
const SILENT_AFTER_MS = 10 * 60 * 1000
const isStep = (v: string): v is CutStep => (CUT_STEPS as readonly string[]).includes(v)

type SessionRow = { id: string; title: string; status: string; variant_id: string | null; event_count: number; started_at: string; last_at: string; finished_at: string | null }
const shape = (r: SessionRow) => {
  const live = r.status === 'live' && Date.now() - Date.parse(r.last_at) < SILENT_AFTER_MS
  return {
    id: r.id, title: r.title, live, state: (live ? 'live' : r.status === 'done' ? 'done' : 'stopped') as 'live' | 'done' | 'stopped',
    variantId: r.variant_id, events: r.event_count, startedAt: r.started_at, seconds: Math.max(0, (Date.parse(r.finished_at ?? r.last_at) - Date.parse(r.started_at)) / 1000),
  }
}
export type CutSession = ReturnType<typeof shape>
const COLUMNS = 'id,title,status,variant_id,event_count,started_at,last_at,finished_at'

/** The cuts of the active project, newest first. */
export async function listCutSessions(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('cut_sessions').select(COLUMNS).eq('project_id', id).is('archived_at', null).order('started_at', { ascending: false }).limit(60)
  if (error) throw error
  return data.map(shape)
}

/** Events carry storage paths. Only pictures from the session's own folder are turned into links, 1 request for all of them. */
async function withLinks(sessionId: string, rows: { seq: number; step: string; kind: string; data: unknown; t: number }[]): Promise<CutEvent[]> {
  const { supabase, userId } = await requireUser()
  const own = `${userId}/cut-${sessionId}/`
  const events = rows.filter((r) => isStep(r.step)).map((r) => ({ seq: r.seq, step: r.step as CutStep, kind: r.kind, t: Number(r.t), data: (r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? r.data : {}) as Record<string, unknown> }))
  const paths = [...new Set(events.flatMap((e) => framePaths(e.data)).filter((p) => p.startsWith(own)))]
  const links = new Map<string, string>()
  if (paths.length > 0) {
    const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrls(paths, 3600)
    if (error) throw error
    for (const s of data) if (s.path && s.signedUrl) links.set(s.path, s.signedUrl)
  }
  return events.map((e) => ({ ...e, data: mapFrames(e.data, (p) => links.get(p) ?? null) }))
}

/** 1 cut with everything it reported after event number `after`. */
export async function getCut(id: string, after = 0) {
  const { supabase } = await requireUser()
  const sessionId = z.uuid().parse(id)
  const { data: row, error } = await supabase.from('cut_sessions').select(COLUMNS).eq('id', sessionId).is('archived_at', null).maybeSingle()
  if (error) throw error
  if (!row) return null
  const { data: rows, error: ee } = await supabase.from('cut_events').select('seq,step,kind,data,t').eq('session_id', sessionId).gt('seq', z.number().int().min(0).parse(after)).order('seq').limit(2000)
  if (ee) throw ee
  // The finished film of this cut, so it can be watched right where it was made.
  let film: { url: string; poster: string | null } | null = null
  if (row.variant_id) {
    const { data: v, error: ve } = await supabase.from('variants').select('file_path,thumbnail_path').eq('id', row.variant_id).neq('status', 'uploading').maybeSingle()
    if (ve) throw ve
    const url = v ? await signedMediaUrl(v.file_path, 3600) : null
    if (v && url) film = { url, poster: await signedMediaUrl(v.thumbnail_path, 3600) }
  }
  return { session: shape(row), events: await withLinks(sessionId, rows), film }
}
