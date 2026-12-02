import 'server-only'
import { adminClient } from './supabase/admin'
import { sceneBlocks, pickedBlocks } from './scene-blocks'

/** Lays out the blocks of a project from its scenes, once: a project that already has blocks is left as it is. Returns how many were made. */
export async function layOutBlocks(projectId: string, userId: string) {
  const db = adminClient()
  const { data: project, error: pe } = await db.from('projects').select('id').eq('id', projectId).eq('user_id', userId).single()
  if (pe) throw pe
  const { count, error: ce } = await db.from('video_blocks').select('id', { count: 'exact', head: true }).eq('project_id', project.id).is('archived_at', null)
  if (ce) throw ce
  if (count) return 0
  const { data: shots, error } = await db.from('shots').select('no,act').eq('project_id', project.id).is('archived_at', null).order('no')
  if (error) throw error
  const rows = sceneBlocks(shots).map((b) => ({ ...b, user_id: userId, project_id: project.id }))
  if (!rows.length) return 0
  const { error: ie } = await db.from('video_blocks').insert(rows)
  if (ie) throw ie
  return rows.length
}

/**
 * Lays the blocks out anew: from a selection of shots (a short version), or with an empty selection from the scenes (the whole film).
 * Only while no block has a clip or a running job; what was already produced is never thrown away by this.
 * Returns the ids of the new blocks, or why nothing was changed.
 */
export async function relayBlocks(projectId: string, userId: string, selection: string): Promise<{ ids: string[] } | { refused: 'has_clips' | 'no_shots' }> {
  const db = adminClient()
  const { data: project, error: pe } = await db.from('projects').select('id').eq('id', projectId).eq('user_id', userId).single()
  if (pe) throw pe
  const { data: old, error: oe } = await db.from('video_blocks').select('id,tries(id)').eq('project_id', project.id)
  if (oe) throw oe
  const { data: jobs, error: je } = await db.from('production_jobs').select('id').eq('project_id', project.id).not('block_id', 'is', null).limit(1)
  if (je) throw je
  if (old.some((b) => b.tries.length > 0) || jobs.length > 0) return { refused: 'has_clips' }
  const { data: shots, error } = await db.from('shots').select('no,act').eq('project_id', project.id).is('archived_at', null).order('no')
  if (error) throw error
  const plan = selection.trim() ? pickedBlocks(selection, shots.map((s) => s.no)) : sceneBlocks(shots)
  if (!plan || !plan.length) return { refused: 'no_shots' }
  if (old.length) { const { error: de } = await db.from('video_blocks').delete().in('id', old.map((b) => b.id)); if (de) throw de }
  const { data: made, error: ie } = await db.from('video_blocks').insert(plan.map((b) => ({ ...b, user_id: userId, project_id: project.id }))).select('id,position')
  if (ie) throw ie
  return { ids: made.sort((a, b) => a.position - b.position).map((b) => b.id) }
}
