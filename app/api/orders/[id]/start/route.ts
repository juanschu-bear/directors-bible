import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { startOrder } from '@/lib/orders/data'
/** "Los": the order goes to the director in the cloud. */
export async function POST(request: Request, ctx: RouteContext<'/api/orders/[id]/start'>) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    const { id } = await ctx.params
    return Response.json(await startOrder(userId, id, await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
