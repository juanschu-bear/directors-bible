import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from './supabase/admin'
import { runStageWithClient } from './ai/stage-runner'
import { AnthropicProvider, writingModel } from './ai/anthropic'
import type { AIProvider } from './ai/provider'
import { chainValues, type ChainKnown } from './idea-chain'
import { ideaFields, readIdeas } from './inspiration-shared'

export type ChainRow = { id: string; user_id: string; project_id: string; idea: unknown; status: 'running' | 'stopped' | 'needs' | 'failed' | 'written'; at_stage: number | null; stop_requested: boolean; error: string | null; updated_at: string }
/** A run that has not moved for this long is not running any more: its function ended without saying so. */
export const CHAIN_STALE_MS = 20 * 60_000

// The table is newer than the generated database types, so it is addressed without them.
const chains = () => adminClient() as unknown as SupabaseClient

export async function readChain(id: string): Promise<ChainRow> {
  const { data, error } = await chains().from('idea_chains').select('*').eq('id', id).single()
  if (error) throw error
  return data as ChainRow
}
async function mark(id: string, patch: Partial<ChainRow>) {
  const { error } = await chains().from('idea_chains').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}

/**
 * 1 step of the run in one go, on the server and for the owner of the chain: write the step unless it is written, then approve it.
 * 'next' means go on; 'halt' means the run ends here and the row says why (stopped, a step that needs the film maker, a failure).
 */
export async function runChainStep(id: string, stage: number, provider: AIProvider = new AnthropicProvider()): Promise<'next' | 'halt'> {
  const chain = await readChain(id), db = adminClient()
  if (chain.status !== 'running') return 'halt'
  if (chain.stop_requested) { await mark(id, { status: 'stopped' }); return 'halt' }
  try {
    const { data: runs, error } = await db.from('stage_runs').select('id,stage,status,output').eq('project_id', chain.project_id).eq('user_id', chain.user_id).in('status', ['approved', 'draft']).order('created_at', { ascending: false })
    if (error) throw error
    if (runs.some((r) => r.stage === stage && r.status === 'approved')) return 'next'
    await mark(id, { at_stage: stage })
    let runId = runs.find((r) => r.stage === stage && r.status === 'draft' && r.output)?.id ?? null
    if (!runId) {
      const { data: prompt, error: pe } = await db.from('prompt_versions').select('id,placeholders').eq('user_id', chain.user_id).eq('stage', stage).order('slug').order('version', { ascending: false }).limit(1).maybeSingle()
      if (pe) throw pe
      const out = (n: number) => (runs.find((r) => r.stage === n && r.status === 'approved')?.output ?? null) as { recommendation?: number; text?: string } | null
      const known: ChainKnown = { recommendation: out(1)?.recommendation, script: out(3)?.text }
      const idea = readIdeas([chain.idea])[0]
      const values = !prompt ? null : stage === 1 ? (idea ? ideaFields(idea, prompt.placeholders) : null) : chainValues(prompt.placeholders, known)
      if (!prompt || !values) { await mark(id, { status: 'needs' }); return 'halt' }
      runId = (await runStageWithClient(db, chain.user_id, chain.project_id, { stage, promptVersionId: prompt.id, values }, () => {}, provider, writingModel())).id
    }
    const { error: ae } = await chains().rpc('approve_stage_core', { p_id: runId, p_user: chain.user_id })
    if (ae) throw ae
    await mark(id, {})
    return 'next'
  } catch (e) {
    await mark(id, { status: 'failed', error: (e instanceof Error ? e.message : 'step_failed').slice(0, 300) })
    return 'halt'
  }
}
export async function finishChain(id: string) {
  // The shot plan is written: lay out the video blocks from its scenes, so the video page is ready without another press.
  const chain = await readChain(id)
  try { await (await import('./scene-block-actions')).layOutBlocks(chain.project_id, chain.user_id) } catch (e) { console.error('chain_blocks_failed', e instanceof Error ? e.message : e) }
  await mark(id, { status: 'written', at_stage: null })
}
export async function failChain(id: string) { const c = await readChain(id); if (c.status === 'running') await mark(id, { status: 'failed', error: 'run_ended' }) }
