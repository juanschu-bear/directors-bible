import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { standing, type FilmCounts } from './menu'

/** The open film as the rail shows it: its name, its size and how far each station is. Counted with small questions, because every page asks. */
export async function filmStanding() {
  const { supabase } = await requireUser()
  const projectId = await getProjectId()
  const [project, shots, runs, chain, inspirations, variants, exported, others] = await Promise.all([
    supabase.from('projects').select('id,title').eq('id', projectId).single(),
    supabase.from('shots').select('dur,stillStatus,clipStatus').eq('project_id', projectId).is('archived_at', null),
    supabase.from('stage_runs').select('stage,status').eq('project_id', projectId),
    // The table is younger than the typed schema.
    (supabase as unknown as SupabaseClient).from('idea_chains').select('id', { count: 'exact', head: true }).eq('project_id', projectId),
    supabase.from('inspirations').select('ideas:analysis->ideas').eq('project_id', projectId).is('archived_at', null).limit(100),
    supabase.from('variants').select('id', { count: 'exact', head: true }).eq('project_id', projectId).is('archived_at', null).neq('status', 'uploading'),
    supabase.from('media_exports').select('id', { count: 'exact', head: true }).eq('project_id', projectId).eq('kind', 'final_cut').eq('status', 'complete'),
    supabase.from('projects').select('id,title').is('archived_at', null).neq('id', projectId).order('created_at', { ascending: false }).limit(8),
  ])
  if (project.error) throw project.error
  if (shots.error) throw shots.error
  // A table that is not there yet (a migration still to run) counts as empty instead of taking the menu away.
  const rows = shots.data, stageRows = runs.data ?? []
  const counts: FilmCounts = {
    ideas: (inspirations.data ?? []).reduce((n, r) => n + (Array.isArray(r.ideas) ? r.ideas.length : 0), 0),
    ideaTaken: (chain.count ?? 0) > 0 || stageRows.length > 0,
    stages: new Set(stageRows.filter((r) => r.status === 'approved').map((r) => r.stage)).size,
    shots: rows.length,
    stills: rows.filter((s) => s.stillStatus === 'frei').length,
    clips: rows.filter((s) => s.clipStatus === 'frei').length,
    variants: variants.count ?? 0,
    exported: (exported.count ?? 0) > 0,
  }
  return { title: project.data.title, shots: rows.length, seconds: rows.reduce((n, s) => n + Number(s.dur), 0), others: others.data ?? [], ...standing(counts) }
}
export type Film = Awaited<ReturnType<typeof filmStanding>>
