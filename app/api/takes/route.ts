import { z } from 'zod'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { signedMediaUrl } from '@/lib/media'

// A stable address for one recording. The private storage link behind it is renewed on every request,
// so a player on a page that has been open for a long time still plays.
export async function GET(request: Request) {
  try {
    const id = z.uuid().parse(new URL(request.url).searchParams.get('id'))
    const { supabase } = await requireUser()
    const { data, error } = await supabase.from('tries').select('file_path').eq('id', id).maybeSingle()
    if (error) throw error
    const url = await signedMediaUrl(data?.file_path ?? null)
    if (!url) return Response.json({ error: 'not_found' }, { status: 404 })
    return new Response(null, { status: 302, headers: { Location: url, 'Cache-Control': 'private, no-store' } })
  } catch (e) { return apiError(e) }
}
