import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { completeClip } from '@/lib/variants'
import { startReading } from '@/lib/moments/data'
export const maxDuration = 120
export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const { userId } = await requireUser()
    const body = await request.json()
    const result = await completeClip(userId, body.id)
    // Every new clip is read right away: its moments are ready by the time it is opened. A reading that cannot start never fails the upload.
    const from = (() => { try { return new URL(request.headers.get('referer') ?? '').pathname.split('/')[1] } catch { return '' } })()
    const lang = from === 'en' || from === 'es' ? from : 'de'
    await startReading(userId, result.id, lang, { onlyNew: true }).catch((e) => console.error('reading not started', e instanceof Error ? e.message : 'unknown'))
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
