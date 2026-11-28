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
