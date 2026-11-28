'use server'

import { updateShot } from '@/lib/actions'

export async function setStillStatus(id: string, status: 'frei' | 'pruefung' | 'korrigieren') {
  // An approved still unlocks the clip stage for this shot.
  await updateShot(id, status === 'frei' ? { stillStatus: 'frei', clipStatus: 'prompt' } : { stillStatus: status, clipStatus: 'offen' })
}

export async function saveNotes(id: string, form: FormData) {
  await updateShot(id, { notes: String(form.get('notes') ?? '') })
}
