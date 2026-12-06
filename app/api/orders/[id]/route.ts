import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { orderView } from '@/lib/orders/data'
/** The open order window asks here how far the order is. */
export async function GET(_request: Request, ctx: RouteContext<'/api/orders/[id]'>) {
  try {
    const { userId } = await requireUser()
    const { id } = await ctx.params
    return Response.json(await orderView(userId, id), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
