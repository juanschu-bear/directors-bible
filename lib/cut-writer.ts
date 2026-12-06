import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from './supabase/admin'
import { MEDIA_BUCKET } from './media'
import { cutEventInput, type CutStep } from './cut-events'

/**
 * The cloud director reports to the Director's Cut the same way the editor in the chat does: a session and a row of small events.
 * The cutting table on the page folds them into the same picture, live and in playback.
 */
const db = () => adminClient() as unknown as SupabaseClient
type Ev = { step: CutStep; kind: string; data?: Record<string, unknown> }

export async function beginCut(userId: string, projectId: string, title: string) {
  const { data, error } = await db().from('cut_sessions').insert({ user_id: userId, project_id: projectId, title: title.slice(0, 120) || 'Director' }).select('id').single()
  if (error) throw error
  return data.id as string
}

/** Appends events in order. The session's counter gives the numbers; 1 director writes to 1 session, so they never collide. */
export async function cutEvents(userId: string, sessionId: string, events: Ev[]) {
  if (!events.length) return
  const { data: s, error } = await db().from('cut_sessions').select('id,status,event_count,started_at').eq('id', sessionId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (!s || s.status !== 'live') return
  const now = Date.now(), clock = Math.max(0, (now - Date.parse(s.started_at as string)) / 1000)
  const rows = events.map((e, i) => {
    const v = cutEventInput.parse({ step: e.step, kind: e.kind, data: e.data ?? {} })
    return { session_id: s.id, seq: (s.event_count as number) + i + 1, user_id: userId, step: v.step, kind: v.kind, data: v.data, t: clock }
  })
  const saved = await db().from('cut_events').insert(rows)
  if (saved.error) throw saved.error
  const up = await db().from('cut_sessions').update({ event_count: (s.event_count as number) + rows.length, last_at: new Date(now).toISOString() }).eq('id', s.id)
  if (up.error) throw up.error
}

export async function endCut(userId: string, sessionId: string, status: 'done' | 'stopped', variantId: string | null) {
  const now = new Date().toISOString()
  const { error } = await db().from('cut_sessions').update({ status, variant_id: variantId, finished_at: now, last_at: now }).eq('id', sessionId).eq('user_id', userId)
  if (error) throw error
}

/** The session's own folder: only pictures from here are shown on the cutting table. */
export const cutFolder = (userId: string, sessionId: string) => `${userId}/cut-${sessionId}/`

/** Copies a picture into the session's folder, so the cutting table may show it. A picture that cannot be copied is simply left out. */
export async function cutPicture(userId: string, sessionId: string, from: string | null, name: string) {
  if (!from) return null
  const to = `${cutFolder(userId, sessionId)}${name}`
  const { error } = await db().storage.from(MEDIA_BUCKET).copy(from, to)
  return error ? null : to
}

/** Upload links into the session's folder, for pictures the render makes. Asked for 10 at a time. */
export async function cutUploads(userId: string, sessionId: string, names: string[]) {
  const out: { path: string; url: string }[] = []
  for (let i = 0; i < names.length; i += 10) {
    out.push(...(await Promise.all(names.slice(i, i + 10).map(async (n) => {
      const path = `${cutFolder(userId, sessionId)}${n}`
      const { data, error } = await db().storage.from(MEDIA_BUCKET).createSignedUploadUrl(path, { upsert: true })
      if (error) throw error
      return { path, url: data.signedUrl }
    }))))
  }
  return out
}

/**
 * A director that reports while it works: events are collected and written every few hundred milliseconds, 1 batch after the other,
 * so the numbers never race and the table on the page gets the work as it happens. A failed write is logged and the work goes on.
 */
export function cutFeed(userId: string, sessionId: string | null, every = 350) {
  let queue: Ev[] = [], timer: ReturnType<typeof setTimeout> | null = null
  let chain: Promise<void> = Promise.resolve()
  const flush = () => {
    timer = null
    const batch = queue
    queue = []
    if (batch.length && sessionId) chain = chain.then(() => cutEvents(userId, sessionId, batch)).catch((e) => console.error('cut feed write failed', e instanceof Error ? e.message : 'unknown'))
    return chain
  }
  return {
    push(...events: Ev[]) { if (!sessionId || !events.length) return; queue.push(...events); if (!timer) timer = setTimeout(flush, every) },
    async drain() { if (timer) clearTimeout(timer); await flush() },
  }
}
