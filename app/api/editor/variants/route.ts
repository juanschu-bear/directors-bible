import { editorError, editorUser } from '@/lib/editor-auth'
import { beginVariant } from '@/lib/variants'
export async function POST(request: Request) {
  try {
    const user = editorUser(request)
    return Response.json(await beginVariant(user, 'claude', await request.json()), { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return editorError(error) }
}
