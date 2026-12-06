import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { understandOrder } from '@/lib/orders/data'
export const maxDuration = 60
/** The order window sends clips and the wish; the model writes the order down as understood. */
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    return Response.json(await understandOrder(userId, await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
