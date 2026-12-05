import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'

export class EditorAuthError extends Error {
  constructor(readonly status: 401 | 503, code: string) { super(code); this.name = 'EditorAuthError' }
}
const digest = (v: string) => createHash('sha256').update(v).digest()
export function keyMatches(given: string | null, expected: string) {
  return Boolean(given) && timingSafeEqual(digest(given!), digest(expected))
}
/**
 * The editor works outside the browser, so it cannot sign in. It shows 1 key instead,
 * which is bound to exactly 1 user. Both values live only in protected server variables.
 */
export function editorUser(request: Request): string {
  const key = process.env.EDITOR_API_KEY
  const user = z.uuid().safeParse(process.env.EDITOR_USER_ID)
  if (!key || key.length < 32 || !user.success) throw new EditorAuthError(503, 'editor_not_configured')
  const header = request.headers.get('authorization')
  if (!keyMatches(header?.startsWith('Bearer ') ? header.slice(7) : null, key)) throw new EditorAuthError(401, 'unauthorized')
  return user.data
}
export function editorError(error: unknown) {
  const headers = { 'Cache-Control': 'no-store' }
  if (error instanceof EditorAuthError) return Response.json({ error: error.message }, { status: error.status, headers })
  if (error instanceof z.ZodError) return Response.json({ error: 'invalid_request', fields: error.issues.map((i) => i.path.join('.')) }, { status: 400, headers })
  const code = error instanceof Error && /^[a-z_]+$/.test(error.message) ? error.message : 'request_failed'
  console.error('editor request failed', code)
  return Response.json({ error: code }, { status: code === 'not_found' ? 404 : 400, headers })
}
