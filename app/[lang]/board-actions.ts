'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { getProjectId } from '@/lib/projects'
import { enqueueCheck } from '@/lib/supervisor'

/** Run the supervisor again over the current still of every shot. Costs no Buzzy credits; a still that now fails drops back to "Korrigieren". */
export async function recheckAll() {
  const { supabase, userId } = await requireUser()
  const projectId = await getProjectId()
  const { data: shots, error } = await supabase.from('shots').select('id').eq('project_id', projectId).is('archived_at', null)
  if (error) throw error
  const { data: tries, error: te } = await supabase.from('tries').select('id,shot_id,decision,created_at').in('shot_id', shots.map((s) => s.id)).eq('kind', 'still').order('created_at', { ascending: false })
  if (te) throw te
  for (const s of shots) {
    const mine = tries.filter((t) => t.shot_id === s.id)
    const pick = mine.find((t) => t.decision === 'approved') ?? mine[0]
    if (pick) await enqueueCheck(pick.id, userId).catch(() => console.error('supervisor_dispatch_failed'))
  }
  revalidatePath('/[lang]/film', 'page')
  revalidatePath('/[lang]', 'page')
}
