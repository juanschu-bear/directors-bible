import 'server-only'
import { adminClient } from './supabase/admin'
import { sceneBlocks } from './scene-blocks'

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
