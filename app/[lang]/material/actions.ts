'use server'

import { revalidatePath } from 'next/cache'
import { archiveClip, archiveMusic, archiveTake, renameFolder, speakTake } from '@/lib/variants'
import { createProject, selectProject } from '@/lib/project-actions'
import { ElevenError } from '@/lib/elevenlabs/client'
import { requireUser } from '@/lib/auth'
import { startReading, startUnread } from '@/lib/moments/data'
import { actionLocale } from '../locale'

const done = () => revalidatePath('/[lang]', 'layout')

export async function pickProject(form: FormData) { await selectProject(String(form.get('project'))); done() }
export async function newProject(form: FormData) {
  const title = String(form.get('title') ?? '').trim()
  if (title) await createProject({ title })
  done()
}
export async function rename(projectId: string, from: string, form: FormData) { await renameFolder(projectId, from, String(form.get('name') ?? '')); done() }
export async function removeClip(id: string) { await archiveClip(id); done() }
export async function removeMusic(id: string) { await archiveMusic(id); done() }
export async function removeTake(id: string) { await archiveTake(id); done() }
/** Speaks 1 text. Answers with a short code instead of throwing, so the studio can say what went wrong. */
export async function speak(input: { projectId: string; voiceId: string; voiceName: string; model: string; text: string; folder: string }): Promise<{ ok: true } | { ok: false; code: string }> {
  try {
    await speakTake(input)
    done()
    return { ok: true }
  } catch (e) {
    if (e instanceof ElevenError) return { ok: false, code: e.code }
    console.error('voice studio failed', e instanceof Error ? e.name : 'unknown')
    return { ok: false, code: 'failed' }
  }
}

/** Reads 1 clip, or reads it again: transcript, measurements, moments. */
export async function readClip(id: string, lang: string) { const { userId } = await requireUser(); await startReading(userId, id, actionLocale(lang)); done() }
/** Reads every clip of the project that was never read. */
export async function readUnread(projectId: string, lang: string) { const { userId } = await requireUser(); await startUnread(userId, projectId, actionLocale(lang)); done() }
