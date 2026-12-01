import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { analyseInspiration } from '@/lib/inspiration'
// Taking a video apart is 1 long answer of the built-in intelligence.
export const maxDuration = 300
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    await requireUser()
    const result = await analyseInspiration(await request.json())
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
