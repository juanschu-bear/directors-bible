import type { Database } from './supabase/database.types'
export type UploadedTry = Database['public']['Tables']['tries']['Row'] & { signedUrl: string | null }
/** Browser helper for file input, clipboard File or DataTransfer File. Throws a machine-readable error code. */
export async function uploadImage(file: File, target: { shotId?: string; assetViewId?: string }): Promise<UploadedTry> {
  const form = new FormData()
  form.set('file', file)
  if (target.shotId) form.set('shotId', target.shotId)
  if (target.assetViewId) form.set('assetViewId', target.assetViewId)
  const response = await fetch('/api/uploads', { method: 'POST', body: form, credentials: 'same-origin' })
  const result = await response.json()
  if (!response.ok) throw new Error(result.error ?? 'request_failed')
  return result as UploadedTry
}
