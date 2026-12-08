import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { start } from 'workflow/api'
import { z } from 'zod'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { adminClient } from './supabase/admin'
import { inspirationIdea } from './inspiration'
import { developIdea } from '../workflows/idea'
import { CHAIN_STALE_MS, type ChainRow } from './idea-chain-run'

export type ChainState = { status: ChainRow['status']; atStage: number | null; stopRequested: boolean } | null
const alive = (c: ChainRow) => c.status === 'running' && Date.now() - new Date(c.updated_at).getTime() < CHAIN_STALE_MS

/** Where the run of the open project stands, for the surface. null: none yet, or the table is not there yet. */
export async function chainState(projectId?: string): Promise<ChainState> {
  const { supabase } = await requireUser()
  const { data, error } = await (supabase as unknown as SupabaseClient).from('idea_chains').select('*').eq('project_id', await getProjectId(projectId)).maybeSingle()
  if (error || !data) return null
  const c = data as ChainRow
  // A run that stopped moving shows as failed, so "continue" is offered instead of an endless "writing".
  return { status: c.status === 'running' && !alive(c) ? 'failed' : c.status, atStage: c.at_stage, stopRequested: c.stop_requested }
}

/** Starts the run for the open project, or continues it at its open step. A run that is alive is left alone. */
export async function startChain(ideaRef?: string) {
  const { userId } = await requireUser(), projectId = await getProjectId(), db = adminClient() as unknown as SupabaseClient
  const { data: old, error } = await db.from('idea_chains').select('*').eq('project_id', projectId).eq('user_id', userId).maybeSingle()
  if (error) throw error
  if (old && alive(old as ChainRow)) return { started: false }
  const idea = (ideaRef ? await inspirationIdea(z.string().max(80).parse(ideaRef)) : null) ?? (old as ChainRow | null)?.idea ?? null
  const { data, error: ue } = await db.from('idea_chains').upsert({ user_id: userId, project_id: projectId, idea, status: 'running', stop_requested: false, error: null, updated_at: new Date().toISOString() }, { onConflict: 'project_id' }).select('id').single()
  if (ue) throw ue
  try { const run = await start(developIdea, [data.id]); await db.from('idea_chains').update({ workflow_id: run.runId }).eq('id', data.id) }
  catch { await db.from('idea_chains').update({ status: 'failed', error: 'dispatch_failed' }).eq('id', data.id); throw new Error('dispatch_failed') }
  return { started: true }
}

/** Asks the run to end after the step it is writing. */
export async function stopChain() {
  const { userId } = await requireUser(), projectId = await getProjectId()
  const { error } = await (adminClient() as unknown as SupabaseClient).from('idea_chains').update({ stop_requested: true }).eq('project_id', projectId).eq('user_id', userId).eq('status', 'running')
  if (error) throw error
  return { ok: true }
}
