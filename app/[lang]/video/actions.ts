'use server'

import { revalidatePath } from 'next/cache'
import { configureBlock, splitBlock, mergeBlocks, decideTry, createFinalCut } from '@/lib/video-actions'
import { getProjectId } from '@/lib/projects'

const done = () => revalidatePath('/[lang]', 'layout')

export async function setupBlock(blockId: string, form: FormData) {
  await configureBlock(blockId, {
    model: String(form.get('model')),
    quality: String(form.get('quality')) === 'final' ? 'final' : 'draft',
    strategy: String(form.get('strategy')) === 'single' ? 'single' : 'combined',
    promptForm: String(form.get('promptForm')) === 'timestamped' ? 'timestamped' : 'continuous',
  })
  done()
}
export async function split(blockId: string, form: FormData) {
  await splitBlock(await getProjectId(), blockId, Number(form.get('afterShot')))
  done()
}
export async function merge(firstId: string, secondId: string) {
  await mergeBlocks(await getProjectId(), firstId, secondId)
  done()
}
export async function decide(tryId: string, decision: 'approved' | 'rejected') {
  await decideTry(tryId, decision)
  done()
}
export async function finalCut() {
  await createFinalCut()
  done()
}

export async function setNarrator(shotId: string, form: FormData) {
  const assetId = String(form.get('assetId') ?? '')
  if (!assetId) throw new Error('Speaker required')
  const { setShotSpeaker } = await import('@/lib/voice-production')
  await setShotSpeaker(shotId, assetId)
  done()
}
