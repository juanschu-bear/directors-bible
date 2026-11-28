import 'server-only'
import { requireUser } from './auth'
export const MEDIA_BUCKET = 'production-media'
/** Private URLs expire after 15 minutes. Re-fetch the parent record to renew. */
export async function signedMediaUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  const { supabase, userId } = await requireUser()
  if (!path.startsWith(`${userId}/`)) throw new Error('Invalid media owner')
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 900)
  if (error) throw error
  return data.signedUrl
}
