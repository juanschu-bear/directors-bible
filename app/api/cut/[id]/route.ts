import { apiError } from '@/lib/http'
import { getCut } from '@/lib/cut'

/** The open page asks here for what the cut has reported since the last event it knows. */
export async function GET(request: Request, ctx: RouteContext<'/api/cut/[id]'>) {
  try {
    const { id } = await ctx.params
    const after = Number(new URL(request.url).searchParams.get('after') ?? 0)
    const cut = await getCut(id, Number.isInteger(after) && after >= 0 ? after : 0)
    if (!cut) return Response.json({ error: 'not_found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } })
    return Response.json(cut, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
