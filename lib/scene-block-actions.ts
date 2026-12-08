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
 * A block that already has a clip or a job on its way stays exactly as it is, and its shots count as taken care of;
 * only blocks nothing was produced for are replaced. So nothing that was paid for is thrown away or made twice.
 */
export async function relayBlocks(projectId: string, userId: string, selection: string): Promise<{ ids: string[]; kept: number } | { refused: 'no_shots' }> {
  const db = adminClient()
  const { data: project, error: pe } = await db.from('projects').select('id').eq('id', projectId).eq('user_id', userId).single()
  if (pe) throw pe
  const { data: old, error: oe } = await db.from('video_blocks').select('id,shot_from,shot_to,tries(id)').eq('project_id', project.id).is('archived_at', null)
  if (oe) throw oe
  const { data: jobs, error: je } = await db.from('production_jobs').select('block_id,status').eq('project_id', project.id).not('block_id', 'is', null)
  if (je) throw je
  const busy = new Set(jobs.filter((j) => !['failed', 'cancelled', 'quoted', 'needs_juan'].includes(j.status)).map((j) => j.block_id))
  const kept = old.filter((b) => b.tries.length > 0 || busy.has(b.id)), free = old.filter((b) => !kept.includes(b))
  const { data: shots, error } = await db.from('shots').select('no,act').eq('project_id', project.id).is('archived_at', null).order('no')
  if (error) throw error
  const covered = (no: number) => kept.some((b) => no >= b.shot_from && no <= b.shot_to)
  const open = shots.filter((s) => !covered(s.no))
  const picked = selection.trim() ? pickedBlocks(selection, shots.map((s) => s.no)) : null
  if (selection.trim() && !picked) return { refused: 'no_shots' }
  const wanted = picked ? open.filter((s) => picked.some((b) => s.no >= b.shot_from && s.no <= b.shot_to)) : open
  const fresh = picked ? pickedBlocks(wanted.map((s) => s.no).join(','), wanted.map((s) => s.no)) ?? [] : sceneBlocks(wanted)
  if (!fresh.length && !kept.length) return { refused: 'no_shots' }
  // Positions are unique per project, so the kept blocks step aside first and take their place in film order at the end.
  for (const [i, b] of kept.entries()) { const { error: te } = await db.from('video_blocks').update({ position: 1000 + i }).eq('id', b.id); if (te) throw te }
  if (free.length) { const { error: de } = await db.from('video_blocks').delete().in('id', free.map((b) => b.id)); if (de) throw de }
  const order = [...kept.map((b) => ({ id: b.id as string | null, shot_from: b.shot_from, shot_to: b.shot_to })), ...fresh.map((b) => ({ id: null as string | null, shot_from: b.shot_from, shot_to: b.shot_to }))].sort((x, y) => x.shot_from - y.shot_from)
  const rows = order.map((b, i) => ({ ...b, position: i + 1 }))
  const add = rows.filter((b) => b.id === null).map((b) => ({ position: b.position, shot_from: b.shot_from, shot_to: b.shot_to, user_id: userId, project_id: project.id }))
  let ids: string[] = []
  if (add.length) { const { data: made, error: ie } = await db.from('video_blocks').insert(add).select('id,position'); if (ie) throw ie; ids = made.sort((x, y) => x.position - y.position).map((b) => b.id) }
  for (const b of rows.filter((x) => x.id !== null)) { const { error: ue } = await db.from('video_blocks').update({ position: b.position }).eq('id', b.id as string); if (ue) throw ue }
  return { ids, kept: kept.length }
}
