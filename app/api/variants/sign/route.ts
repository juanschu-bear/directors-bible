import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { beginVariant } from '@/lib/variants'
export const maxDuration = 120
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    const body = await request.json()
    const result = await beginVariant(userId, 'upload', body)
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
