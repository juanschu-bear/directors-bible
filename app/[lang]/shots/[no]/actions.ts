'use server'

import { updateShot } from '@/lib/actions'

export async function setStillStatus(id: string, tryId: string, status: 'frei' | 'pruefung' | 'korrigieren') {
  // The explicit decision on the try is what the final cut and the package export read.
  const { decideTry } = await import('@/lib/video-actions')
  if (status === 'frei') await decideTry(tryId, 'approved')
  if (status === 'korrigieren') await decideTry(tryId, 'rejected')
  // An approved still unlocks the clip stage for this shot and clears the recheck flag.
  // decideTry already sets the still status for exactly this attempt. Passing it again here would re-decide the newest attempt instead.
  await updateShot(id, status === 'frei' ? { clipStatus: 'prompt', needs_recheck: false } : status === 'korrigieren' ? { clipStatus: 'offen' } : { stillStatus: 'pruefung', clipStatus: 'offen' })
  if (status === 'pruefung') {
    const { requireUser } = await import('@/lib/auth')
    const { supabase } = await requireUser()
    await supabase.from('tries').update({ decision: 'pending' }).eq('id', tryId)
  }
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

/** Remove one attempt from a shot. The image file stays in storage because a reference view can share it. */
export async function removeTry(shotId: string, tryId: string) {
  const { requireUser } = await import('@/lib/auth')
  const { supabase } = await requireUser()
  const { data: gone, error } = await supabase.from('tries').delete().eq('id', tryId).eq('shot_id', shotId).select('decision,kind').single()
  if (error) throw error
  if (gone.kind === 'still') {
    const { data: left, error: le } = await supabase.from('tries').select('decision').eq('shot_id', shotId).eq('kind', 'still')
    if (le) throw le
    // Without an approved still the shot is open again; the clip stage locks with it.
    if (!left.some((x) => x.decision === 'approved')) await updateShot(shotId, { stillStatus: left.length ? 'pruefung' : 'offen', clipStatus: 'offen' })
  }
  const { revalidatePath } = await import('next/cache')
  revalidatePath('/[lang]/shots/[no]', 'page')
}

export async function savePrompt(id: string, form: FormData) {
  const prompt = String(form.get('prompt') ?? '').trim()
  if (!prompt) throw new Error('Prompt required')
  await updateShot(id, { prompt })
}
