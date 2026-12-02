'use server'

import { revalidatePath } from 'next/cache'
import { configureBlock, splitBlock, mergeBlocks, decideTry, createFinalCut } from '@/lib/video-actions'
import { getProjectId } from '@/lib/projects'

const done = () => revalidatePath('/[lang]', 'layout')

export async function setupBlock(blockId: string, form: FormData) {
  await configureBlock(blockId, {
    model: String(form.get('model')),
    // The resolution is the real choice. quality only keeps the old 2-step field in step: small resolutions count as draft.
    quality: /^(360p|480p|720p|768p)$/.test(String(form.get('resolution'))) ? 'draft' : 'final',
    resolution: String(form.get('resolution')),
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

/** Lays out the blocks of the open project from the scenes of its shot plan. */
export async function layOut() {
  const { requireUser } = await import('@/lib/auth'), { layOutBlocks } = await import('@/lib/scene-block-actions')
  const { userId } = await requireUser()
  await layOutBlocks(await getProjectId(), userId)
  done()
}

/** Changes what is spoken in 1 shot. Only the spoken text changes; the image and everything else about the shot stay. */
export async function setLine(shotId: string, form: FormData) {
  const { requireUser } = await import('@/lib/auth'), { z } = await import('zod'), { adminClient } = await import('@/lib/supabase/admin')
  const { userId } = await requireUser()
  const line = z.string().trim().min(1).max(4000).parse(String(form.get('line') ?? ''))
  // Written by the server for the owner of the shot only; the surface's own rights on shots do not cover this field for certain.
  const { data, error } = await adminClient().from('shots').update({ vo: line }).eq('id', z.uuid().parse(shotId)).eq('user_id', userId).select('id')
  if (!error && data.length === 0) throw new Error('shot_not_found')
  if (error) throw error
  done()
}

/**
 * A speaker that is only heard, never seen: a narrator, or a voice from the off. It is a figure without image slots,
 * so it can be given a voice and a line, and nothing ever tries to generate pictures of it.
 */
export async function addVoiceOnly(form: FormData) {
  const { requireUser } = await import('@/lib/auth'), { createAsset } = await import('@/lib/actions')
  const name = String(form.get('name') ?? '').trim().slice(0, 200)
  if (!name) throw new Error('name_required')
  const asset = await createAsset({ kind: 'character', name, description: 'Voice only. This speaker is heard and never seen.' })
  const { supabase } = await requireUser()
  const { error } = await supabase.from('asset_views').update({ image: null, deleted_at: new Date().toISOString() }).eq('asset_id', asset.id)
  if (error) throw error
  done()
}
