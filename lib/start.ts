import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { requireUser } from './auth'
import { getProjectId } from './projects'
import { signedMediaUrl } from './media'
import { listHooks } from './hooks'
import { formReach } from './hooks-shared'
import { countFilm, standing } from './menu'
import { CUT_QUIET_MS, RUNNING, awaitsDecision, creditSummary, heroOf, needsOf, pickIdeas, type Need, type Run, type StartData, type StartFilm } from './start-shared'

const fail = (e: unknown) => { throw e }
const by = <T, K>(rows: T[], key: (r: T) => K) => { const m = new Map<K, T[]>(); for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]); return m }

/**
 * Everything the start page shows, for all films at once: a handful of questions over all projects instead of 1 round per film.
 * Tables that are not there yet (a migration still to run) count as empty, so the start page never breaks on them.
 */
export async function loadStart(): Promise<StartData> {
  const { supabase } = await requireUser()
  // Some tables are younger than the typed schema.
  const db = supabase as unknown as SupabaseClient
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1)).toISOString()
  const [projects, shots, stages, chains, inspirations, variants, exports, jobs, cuts, ledger, knowledge, hooks, active] = await Promise.all([
    supabase.from('projects').select('id,title,created_at,archived_at,monthly_credit_limit').order('created_at', { ascending: false }),
    supabase.from('shots').select('id,no,project_id,dur,stillStatus,clipStatus').is('archived_at', null).order('no'),
    supabase.from('stage_runs').select('project_id,stage,status'),
    db.from('idea_chains').select('project_id'),
    supabase.from('inspirations').select('id,project_id,title,status,created_at,ideas:analysis->ideas').is('archived_at', null).order('created_at', { ascending: false }).limit(100),
    supabase.from('variants').select('id,project_id,title,status,duration,format,subtitles,music_label,thumbnail_path,created_at').is('archived_at', null).neq('status', 'uploading').order('created_at', { ascending: false }).limit(300),
    supabase.from('media_exports').select('project_id').eq('kind', 'final_cut').eq('status', 'complete'),
    supabase.from('production_jobs').select('id,project_id,kind,shot_id,status,created_at,settled_at').in('status', [...RUNNING, 'needs_juan']).order('created_at', { ascending: false }).limit(200),
    db.from('cut_sessions').select('id,project_id,title,last_at,started_at').eq('status', 'live').is('archived_at', null).order('started_at', { ascending: false }).limit(20),
    supabase.from('credit_ledger').select('project_id,amount,status').gte('created_at', monthStart),
    db.from('knowledge_items').select('id,title,category').is('archived_at', null).order('created_at', { ascending: false }).limit(500),
    listHooks().catch(() => []),
    getProjectId().catch(() => null),
  ])
  if (projects.error) fail(projects.error)
  if (shots.error) fail(shots.error)
  const allProjects = projects.data ?? [], allShots = shots.data ?? []
  const shotsOf = by(allShots, (s) => s.project_id)
  const stagesOf = by(stages.data ?? [], (r) => r.project_id)
  const chainsOf = by((chains.data ?? []) as { project_id: string }[], (r) => r.project_id)
  const inspOf = by(inspirations.data ?? [], (r) => r.project_id)
  const variantRows = variants.data ?? []
  const variantsOf = by(variantRows, (r) => r.project_id)
  const exportsOf = by(exports.data ?? [], (r) => r.project_id)
  const jobRows = jobs.data ?? []

  // 1 approved image per film as its cover, asked per film so no question grows too long.
  const covers = new Map(await Promise.all(allProjects.map(async (p) => {
    const list = shotsOf.get(p.id) ?? []
    if (!list.length) return [p.id, null] as const
    const { data } = await supabase.from('tries').select('file_path,thumbnail_path,shot_id').in('shot_id', list.map((s) => s.id)).eq('kind', 'still').eq('decision', 'approved').limit(200)
    const first = list.map((s) => (data ?? []).find((t) => t.shot_id === s.id)).find(Boolean)
    return [p.id, first ? await signedMediaUrl(first.thumbnail_path ?? first.file_path).catch(() => null) : null] as const
  })))

  const film = (p: (typeof allProjects)[number]): StartFilm => {
    const list = shotsOf.get(p.id) ?? []
    const counts = countFilm({
      ideas: (inspOf.get(p.id) ?? []).reduce((n, r) => n + (Array.isArray(r.ideas) ? r.ideas.length : 0), 0),
      chains: chainsOf.get(p.id)?.length ?? 0, stages: stagesOf.get(p.id) ?? [], shots: list,
      variants: variantsOf.get(p.id)?.length ?? 0, exports: exportsOf.get(p.id)?.length ?? 0,
    })
    return { id: p.id, title: p.title, active: p.id === active, archived: Boolean(p.archived_at), cover: covers.get(p.id) ?? null, shots: list.length, seconds: list.reduce((n, s) => n + Number(s.dur), 0), createdAt: p.created_at, counts, standing: standing(counts) }
  }
  const films = allProjects.filter((p) => !p.archived_at).map(film), archived = allProjects.filter((p) => p.archived_at).map(film)
  const titleOf = new Map(allProjects.map((p) => [p.id, p.title]))
  // Only films that are not archived can be opened, so only they lead anywhere from here.
  const live = new Set(films.map((f) => f.id))

  const approvedShots = new Set(allShots.filter((s) => s.stillStatus === 'frei').map((s) => s.id))
  // What waits for you, film by film. A shot whose picture is being made right now waits for nobody.
  const busy = new Set(jobRows.filter((j) => (RUNNING as readonly string[]).includes(j.status) && j.shot_id).map((j) => j.shot_id as string))
  const needs: Need[] = films.flatMap((f) => needsOf({ id: f.id, title: f.title, thumb: f.cover }, shotsOf.get(f.id) ?? [], busy,
    jobRows.filter((j) => j.project_id === f.id && awaitsDecision(j, approvedShots)).length,
    (variantsOf.get(f.id) ?? []).filter((v) => v.status === 'new').length))

  // What is working right now.
  const noOf = new Map(allShots.map((s) => [s.id, s.no]))
  const now = Date.now()
  const allRuns: Run[] = [
    ...((cuts.data ?? []) as { id: string; project_id: string; title: string; last_at: string; started_at: string }[])
      .filter((c) => live.has(c.project_id) && now - new Date(c.last_at).getTime() < CUT_QUIET_MS)
      .map((c): Run => ({ kind: 'cut', projectId: c.project_id, project: titleOf.get(c.project_id) ?? '', shot: null, title: c.title, since: c.started_at, thumb: covers.get(c.project_id) ?? null, path: `/cut/${c.id}` })),
    ...jobRows.filter((j) => live.has(j.project_id) && (RUNNING as readonly string[]).includes(j.status)).map((j): Run => ({
      kind: j.shot_id ? (j.kind === 'clip' ? 'clip' : 'image') : 'other', projectId: j.project_id, project: titleOf.get(j.project_id) ?? '',
      shot: j.shot_id ? noOf.get(j.shot_id) ?? null : null, title: '', since: j.created_at, thumb: covers.get(j.project_id) ?? null, path: '/production',
    })),
  ]
  const runs = allRuns.slice(0, 4)

  // Approved cuts, ready to post, with their pictures.
  const ready = await Promise.all(variantRows.filter((v) => v.status === 'approved' && live.has(v.project_id)).slice(0, 3).map(async (v) => ({
    id: v.id, projectId: v.project_id, project: titleOf.get(v.project_id) ?? '', title: v.title, seconds: Number(v.duration), format: v.format,
    subtitles: v.subtitles, music: v.music_label, thumb: v.thumbnail_path ? await signedMediaUrl(v.thumbnail_path).catch(() => null) : null,
  })))

  const insp = inspirations.data ?? [], readyInsp = insp.filter((r) => r.status === 'ready')
  const newest = readyInsp.find((r) => live.has(r.project_id))
  const hookList = hooks as Awaited<ReturnType<typeof listHooks>>
  const strongest = hookList.filter((h) => h.views !== null).sort((a, b) => (b.views ?? 0) - (a.views ?? 0))[0]
  const notes = (knowledge.data ?? []) as { id: string; title: string; category: string }[]

  return {
    now, hero: heroOf(films), films, archived, needs, runs, more: allRuns.length - runs.length,
    credits: creditSummary((ledger.data ?? []).map((e) => ({ ...e, amount: Number(e.amount) })), allProjects.map((p) => ({ ...p, monthly_credit_limit: Number(p.monthly_credit_limit) }))),
    ready,
    learn: {
      inspirations: readyInsp.length,
      newest: newest ? { id: newest.id, projectId: newest.project_id, title: newest.title, ideas: Array.isArray(newest.ideas) ? newest.ideas.length : 0, at: newest.created_at } : null,
      hooks: hookList.length,
      strongest: strongest ? { id: strongest.id, line: strongest.line, views: strongest.views, form: strongest.form, thumb: strongest.thumb } : null,
      topForm: formReach(hookList)[0] ?? null,
      knowledge: notes.length, notes: notes.slice(0, 2),
    },
    ideas: pickIdeas(insp, allProjects.map((p) => p.title)),
  }
}
