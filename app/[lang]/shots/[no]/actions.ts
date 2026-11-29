'use server'

import { updateShot } from '@/lib/actions'

export async function setStillStatus(id: string, tryId: string, status: 'frei' | 'pruefung' | 'korrigieren') {
  // The explicit decision on the try is what the final cut and the package export read.
  const { decideTry } = await import('@/lib/video-actions')
  if (status === 'frei') await decideTry(tryId, 'approved')
  if (status === 'korrigieren') await decideTry(tryId, 'rejected')
  // An approved still unlocks the clip stage for this shot and clears the recheck flag.
  await updateShot(id, status === 'frei' ? { stillStatus: 'frei', clipStatus: 'prompt', needs_recheck: false } : { stillStatus: status, clipStatus: 'offen' })
}

export async function saveNotes(id: string, form: FormData) {
  await updateShot(id, { notes: String(form.get('notes') ?? '') })
}

export async function recheck(tryId: string) {
  const { rerunCheck } = await import('@/lib/supervisor-actions')
  await rerunCheck(tryId)
}

/** A shot whose plan says "no generation needed": the reference image itself becomes the still. */
export async function useReferenceAsStill(shotId: string, viewId: string) {
  const { requireUser } = await import('@/lib/auth')
  const { supabase } = await requireUser()
  const { data: view, error } = await supabase.from('asset_views').select('id,image').eq('id', viewId).single()
  if (error) throw error
  if (!view.image) throw new Error('reference_image_missing')
  const { data: source, error: te } = await supabase.from('tries').select('id').eq('asset_view_id', view.id).eq('file_path', view.image).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (te) throw te
  if (!source) throw new Error('reference_try_missing')
  const { bindImageToShot } = await import('@/lib/bind-image-actions')
  await bindImageToShot(shotId, source.id)
  const { revalidatePath } = await import('next/cache')
  revalidatePath('/[lang]/shots/[no]', 'page')
}
