import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { renewClipLink } from '@/lib/variants'
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    const body = await request.json()
    return Response.json(await renewClipLink(userId, body.id), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
