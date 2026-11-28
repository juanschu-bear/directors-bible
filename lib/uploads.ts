import {enqueueCheck} from './supervisor'
import 'server-only'
import { requireUser } from './auth'
import { MEDIA_BUCKET, signedMediaUrl } from './media'
import { imageExtension, MAX_IMAGE_BYTES, uploadTarget } from './upload-validation'
export async function uploadManualImage(file: File, target: { shotId?: string; assetViewId?: string }) {
  const parsed = uploadTarget.parse(target)
  const { supabase, userId } = await requireUser()
  if (!(file instanceof File) || file.size === 0 || file.size > MAX_IMAGE_BYTES) throw new Error('Invalid image size')
  const bytes = new Uint8Array(await file.arrayBuffer())
  const extension = imageExtension(bytes, file.type)
  // Check target ownership before spending storage or creating an object.
  const lookup = parsed.shotId
    ? supabase.from('shots').select('id').eq('id', parsed.shotId).single()
    : supabase.from('asset_views').select('id').eq('id', parsed.assetViewId!).single()
  const { error: targetError } = await lookup
  if (targetError) throw targetError
  const path = `${userId}/${crypto.randomUUID()}.${extension}`
  const { error: uploadError } = await supabase.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: file.type, upsert: false })
  if (uploadError) throw uploadError
  const { data, error } = await supabase.rpc('record_manual_image', {
    p_path: path, p_shot_id: parsed.shotId, p_asset_view_id: parsed.assetViewId,
  })
  if (error) {
    const { error: cleanupError } = await supabase.storage.from(MEDIA_BUCKET).remove([path])
    if (cleanupError) console.error('Upload rollback failed', { path, code: cleanupError.name })
    throw error
  }
  await enqueueCheck(data.id,userId).catch(()=>console.error("supervisor_dispatch_failed"))
  // A signing failure must not turn a committed upload into an apparent failed write.
  const signedUrl = await signedMediaUrl(path).catch(() => null)
  return { ...data, signedUrl }
}
