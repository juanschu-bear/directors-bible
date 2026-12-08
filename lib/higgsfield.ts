import 'server-only'
import { z } from 'zod'
import { ANGLE_MAX_S, ANGLE_MIN_S } from './orders/angle-plan'

/**
 * The generation service for new camera angles, as its official API describes it (docs.higgsfield.ai): 1 key made of an id and a
 * secret, sent in the Authorization header and only from the server; a request is submitted, then its status is asked until it is
 * completed, failed, flagged or canceled. Outputs stay there for at least 7 days, so a finished clip is copied into our storage at once.
 */
const BASE = 'https://api.higgsfield.ai'


export function angleReady() {
  return !!(process.env.HF_API_KEY_ID && process.env.HF_API_KEY_SECRET)
}

function auth() {
  const id = process.env.HF_API_KEY_ID, secret = process.env.HF_API_KEY_SECRET
  if (!id || !secret) throw new Error('angle_not_set_up')
  return `Key ${id}:${secret}`
}

const requestSchema = z.object({ request_id: z.string().min(1), status: z.string(), status_url: z.string().optional() })
const statusSchema = z.object({
  request_id: z.string().optional(),
  status: z.string(),
  video: z.object({ url: z.string().url() }).nullish(),
  error: z.unknown().optional(),
})
export type AngleStatus = { state: 'wait' | 'done' | 'failed'; url: string | null; error: string | null }

async function call(path: string, init: RequestInit & { idempotency?: string } = {}) {
  const r = await fetch(BASE + path, {
    ...init,
    headers: { Authorization: auth(), 'Content-Type': 'application/json', Accept: 'application/json', ...(init.idempotency ? { 'Idempotency-Key': init.idempotency } : {}), ...init.headers },
    cache: 'no-store',
  })
  const text = await r.text()
  if (!r.ok) {
    // The body names what went wrong; the key never shows in it. 402 is an empty balance.
    console.error('angle service', r.status, text.slice(0, 400))
    throw new Error(r.status === 401 ? 'angle_key_invalid' : r.status === 402 ? 'angle_balance' : r.status === 422 || r.status === 400 ? 'angle_rejected' : 'angle_service')
  }
  return text ? JSON.parse(text) : {}
}

/**
 * Submits 1 new camera angle: the source clip of the sentence (a public link, MP4) and the description of the camera moves. The
 * same key never makes a second paid request: a repeated submit with it returns the first one.
 */
export async function submitAngle(o: { prompt: string; videoUrl: string; seconds: number; key: string }): Promise<string> {
  const seconds = Math.max(ANGLE_MIN_S, Math.min(ANGLE_MAX_S, Math.round(o.seconds)))
  const body = { prompt: o.prompt, video_url: o.videoUrl, duration: seconds, resolution: '1080p', aspect_ratio: 'adaptive' }
  return requestSchema.parse(await call('/kling-video/v4.0/video-edit', { method: 'POST', body: JSON.stringify(body), idempotency: o.key })).request_id
}

/** Where a submitted angle stands: still being made, done with its clip, or failed (also when it was flagged or canceled). */
export async function angleStatus(requestId: string): Promise<AngleStatus> {
  if (!/^[\w-]{6,80}$/.test(requestId)) throw new Error('angle_request_invalid')
  const s = statusSchema.parse(await call(`/requests/${requestId}/status`))
  if (s.status === 'completed') return s.video?.url ? { state: 'done', url: s.video.url, error: null } : { state: 'failed', url: null, error: 'no_video' }
  if (['failed', 'nsfw', 'canceled', 'cancelled'].includes(s.status)) return { state: 'failed', url: null, error: s.status === 'failed' ? String(typeof s.error === 'string' ? s.error : 'failed').slice(0, 180) : s.status }
  return { state: 'wait', url: null, error: null }
}

/** Stops a request that took too long, so it can't finish and be paid for after the video gave up on it. */
export async function cancelAngle(requestId: string) {
  if (!/^[\w-]{6,80}$/.test(requestId)) return
  await call(`/requests/${requestId}/cancel`, { method: 'POST' }).catch(() => null)
}
