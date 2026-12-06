import { requireUser } from '@/lib/auth'
import { orderApiError } from '@/lib/orders/http'
import { orderContext } from '@/lib/orders/data'
/** What the order window offers to pick from: the clips and the music of the project. */
export async function GET(request: Request) {
  try {
    const { userId } = await requireUser()
    const projectId = new URL(request.url).searchParams.get('projectId') ?? ''
    return Response.json(await orderContext(userId, projectId), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return orderApiError(error) }
}
