import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { transcribeWish } from '@/lib/orders/data'
export const maxDuration = 90
/** A spoken wish comes in as a recording and goes back as text. */
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    const text = await transcribeWish(userId, await request.arrayBuffer(), request.headers.get('content-type') ?? '')
    return Response.json({ text }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
