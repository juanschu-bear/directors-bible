import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { readSpots } from '@/lib/orders/spots'
export const maxDuration = 60
/** Notes on places of a finished video come in with their pictures and go back as the exact changes the director understood. Nothing is changed yet. */
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    return Response.json(await readSpots(userId, await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
