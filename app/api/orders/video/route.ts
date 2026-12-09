import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { materialOfVideo } from '@/lib/orders/data'
/** A wish on a finished video: the order window asks which material the video brings along. */
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    return Response.json(await materialOfVideo(userId, await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
