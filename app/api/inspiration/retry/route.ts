import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { retryInspiration } from '@/lib/inspiration'
// Starting an analysis again takes as long as the 1st time.
export const maxDuration = 300
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    await requireUser()
    const result = await retryInspiration(await request.json())
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
