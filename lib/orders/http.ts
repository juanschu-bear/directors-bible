import { ZodError } from 'zod'
import { apiError } from '../http'

/** The reasons the order window can explain in plain words; everything else stays a general failure. */
const KNOWN = new Set(['not_found', 'clip_missing', 'recording_too_short', 'recording_too_long', 'recording_format', 'model_answer_unreadable', 'dispatch_failed', 'plan_missing', 'plan_changed', 'order_running', 'order_rendering'])
export function orderApiError(error: unknown) {
  if (error instanceof ZodError) return Response.json({ error: 'invalid_order' }, { status: 400, headers: { 'Cache-Control': 'no-store' } })
  if (error instanceof Error && KNOWN.has(error.message)) return Response.json({ error: error.message }, { status: error.message === 'not_found' ? 404 : 400, headers: { 'Cache-Control': 'no-store' } })
  return apiError(error)
}
