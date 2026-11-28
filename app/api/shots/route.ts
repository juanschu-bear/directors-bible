import { listShots, getShot } from '@/lib/shots'
import { apiError } from '@/lib/http'
export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams
    const project = params.get('projectId') ?? undefined
    const no = params.get('no')
    const data = no === null ? await listShots(project) : await getShot(Number(no), project)
    return Response.json(data, { status: data === null ? 404 : 200, headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
