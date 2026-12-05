import { uploadManualImage } from '@/lib/uploads'
import { requireUser } from '@/lib/auth'
import { apiError } from '@/lib/http'
import { MAX_IMAGE_BYTES } from '@/lib/upload-validation'
import { revalidatePath } from 'next/cache'
export async function POST(request: Request) {
  try {
    await requireUser()
    if (request.headers.get('origin') !== new URL(request.url).origin) return Response.json({ error: 'invalid_origin' }, { status: 403 })
    const length = Number(request.headers.get('content-length'))
    if (length > MAX_IMAGE_BYTES + 65536) return Response.json({ error: 'image_too_large' }, { status: 413 })
    const form = await request.formData()
    const file = form.get('file')
    if (!(file instanceof File)) return Response.json({ error: 'file_required' }, { status: 400 })
    const shotId = form.get('shotId')
    const assetViewId = form.get('assetViewId')
    const result = await uploadManualImage(file, {
      ...(shotId ? { shotId: String(shotId) } : {}), ...(assetViewId ? { assetViewId: String(assetViewId) } : {}),
    })
    revalidatePath('/[lang]', 'layout')
    return Response.json(result, { status: 201, headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) { return apiError(error) }
}
