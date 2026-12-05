import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { inspirationSlot } from '@/lib/inspiration'
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    await requireUser()
    return Response.json(await inspirationSlot(await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
