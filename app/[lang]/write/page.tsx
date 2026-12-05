import { SubmitButton } from '@/components/SubmitButton'
import { getDictionary, getLocale } from '../dictionaries'
import { listPrompts, listStageRuns } from '@/lib/stages'
import { dependencies } from '@/lib/stage-contract'
import { redirect } from 'next/navigation'
import { approveStage, reopenStage, editStageRun } from '@/lib/stage-actions'
import { StageRunner } from '@/components/StageRunner'
import { inspirationIdea } from '@/lib/inspiration'
import { IdeaChain, type ChainStep } from '@/components/IdeaChain'
import { catalog, pick } from '@/lib/catalog'
import { getProjectId } from '@/lib/projects'
import { chainState } from '@/lib/idea-chain-actions'

export const instant = false

async function approve(id: string) { 'use server'; await approveStage(id) }
async function reopen(id: string) { 'use server'; await reopenStage(id) }
async function correct(id: string, lang: string, stage: number, form: FormData) {
  'use server'
  let ok = true
  try { await editStageRun(id, JSON.parse(String(form.get('output') ?? ''))) } catch { ok = false }
  redirect(`/${lang}/write?${ok ? 'saved' : 'error'}=${stage}#stage-${stage}`)
}

type Output = { text?: string; directions?: { title: string; concept: string }[]; recommendation?: number; assets?: unknown[]; rules?: unknown[]; sheets?: unknown[]; shots?: unknown[] }

export default async function WritePage({ searchParams }: PageProps<'/[lang]/write'>) {
  const query = await searchParams
  const failedStage = Number(query.error)
  const taken = typeof query.idea === 'string' ? await inspirationIdea(query.idea).catch(() => null) : null
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.write
  const [prompts, runs, imageModels, projectId, chain] = await Promise.all([listPrompts(), listStageRuns(), catalog('image').catch(() => []), getProjectId(), chainState()])
  const chip: Record<string, [string, string]> = { approved: ['frei', t.sApproved], draft: ['pruefung', t.sDraft], outdated: ['korrigieren', t.sOutdated], failed: ['korrigieren', t.sFailed], running: ['prompt', t.sRunning] }
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  const stages = [1, 2, 3, 4, 5, 6, 7, 8]
  const latest = (n: number) => runs.find((r) => r.stage === n && r.status !== 'failed') ?? runs.find((r) => r.stage === n)
  const approved = (n: number) => runs.some((r) => r.stage === n && r.status === 'approved')
  // The run in one go: where each step stands, and how long it took from its start to its approval.
  const chainSteps: ChainStep[] = stages.map((n) => {
    const done = runs.find((r) => r.stage === n && r.status === 'approved'), live = runs.find((r) => r.stage === n && (r.status === 'running' || (r.status === 'draft' && r.output)))
    return { stage: n, name: t.stages[n - 1], status: done ? 'approved' : live ? (live.status as 'running' | 'draft') : 'open', seconds: done?.approved_at ? Math.max(0, Math.round((new Date(done.approved_at).getTime() - new Date(done.created_at).getTime()) / 1000)) : null, startedAt: done ? null : live?.created_at ?? null }
  })
  const imageModel = imageModels.find((m) => m.id.includes('seedream-5-5')) ?? imageModels[0]
  const world = imageModel ? { projectId, model: imageModel.id, resolution: pick(imageModel.resolutions, ['2k', '1k']), ratios: { character: pick(imageModel.aspectRatios, ['2:3', '3:4', '9:16']), location: pick(imageModel.aspectRatios, ['16:9', '3:2', '4:3']), prop: pick(imageModel.aspectRatios, ['1:1', '4:3', '3:2']) } } : null

  return (
    <section className="screen" id="write">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_bible.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_bible.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        {(taken || runs.length > 0 || chain) && <IdeaChain steps={chainSteps} chain={chain} ideaRef={taken && typeof query.idea === 'string' ? query.idea : null} hasIdea={Boolean(taken || chain)} world={world} labels={dict.chain} locale={lang} lang={lang} />}
        <ol className="flow" aria-label={t.title}>
          {stages.map((n) => {
            const r = latest(n)
            return <li key={n} className={r?.status === 'approved' ? 'done' : r ? 'now' : undefined}><a href={`#stage-${n}`} style={{ textDecoration: 'none', display: 'contents' }}><span className="d">{r?.status === 'approved' ? '✓' : n}</span>{t.stages[n - 1]}</a></li>
          })}
        </ol>
        <div className="stack" style={{ maxWidth: 900 }}>
          {stages.map((n) => {
            const run = latest(n)
            const [cls, label] = run ? (chip[run.status] ?? ['offen', run.status]) : ['offen', t.sNone]
            const missing = (dependencies[n] ?? []).filter((d) => !approved(d))
            // Latest version of each template for this stage.
            const list = prompts.filter((p) => p.stage === n).filter((p, i, all) => all.findIndex((x) => x.slug === p.slug) === i)
            const out = (run?.output ?? null) as Output | null
            const older = runs.filter((r) => r.stage === n && r.id !== run?.id).length
            const counts = out ? [['assets', out.assets], ['rules', out.rules], ['sheets', out.sheets], ['shots', out.shots]].filter(([, v]) => Array.isArray(v)).map(([k, v]) => `${(v as unknown[]).length} ${k}`).join(', ') : ''
            return (
              <article className="panel block" key={n} id={`stage-${n}`}>
                <div className="top2"><h2>{n}. {t.stages[n - 1]}</h2><span className={`chip s-${cls}`}>{label}</span></div>
                {run && (
                  <div style={{ display: 'grid', gap: 12 }}>
                    <p className="note">{df.format(new Date(run.created_at))} · {run.model}{older > 0 ? ` · ${t.history.replace('{n}', String(older))}` : ''}</p>
                    {run.status === 'failed' && run.error && <p className="note" style={{ color: 'var(--coral)' }}>{t.why} {run.error}</p>}
                    {out?.directions && (
                      <div style={{ display: 'grid', gap: 10 }}>
                        <div className="note">{t.directions}</div>
                        {out.directions.map((d, i) => (
                          <div className="lock" key={i} style={{ display: 'block' }}><b>{i + 1}. {d.title}</b>{out.recommendation === i + 1 && <span className="chip s-frei" style={{ marginLeft: 8 }}>{t.recommended}</span>}<p style={{ marginTop: 4 }}>{d.concept}</p></div>
                        ))}
                      </div>
                    )}
                    {counts && <p className="note">{t.counts.replace('{x}', counts)}</p>}
                    {(out?.text || run.raw_text) && <details className="help" open={run.status === 'draft'}><summary>{t.result}</summary><div className="promptbox" style={{ whiteSpace: 'pre-wrap', marginTop: 10, maxHeight: 520, overflow: 'auto' }}>{out?.text ?? run.raw_text}</div></details>}
                    {run.status === 'draft' && out && (
                      <details className="help" open={failedStage === n}>
                        <summary>{t.editResult}</summary>
                        {failedStage === n && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600, marginTop: 8 }}>{t.editError}</p>}
                        <form action={correct.bind(null, run.id, lang, n)} style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                          <span className="note">{t.editHint}</span>
                          <textarea className="input" name="output" defaultValue={JSON.stringify(out, null, 2)} style={{ minHeight: 320, fontFamily: 'ui-monospace,Menlo,monospace', fontSize: '.85rem' }} aria-label={t.editResult}></textarea>
                          <SubmitButton className="btn ghost" style={{ justifySelf: 'start' }}>{t.saveResult}</SubmitButton>
                        </form>
                      </details>
                    )}
                    <div className="row">
                      {run.status === 'draft' && out && <form action={approve.bind(null, run.id)}><SubmitButton className="btn primary">{t.approve}</SubmitButton></form>}
                      {run.status === 'approved' && <form action={reopen.bind(null, run.id)}><SubmitButton className="btn ghost">{t.reopen}</SubmitButton></form>}
                      {run.status === 'approved' && n < 8 && <span className="note" style={{ alignSelf: 'center' }}>{t.reopenNote}</span>}
                    </div>
                  </div>
                )}
                {missing.length > 0
                  ? <div className="lock"><span>{t.locked.replace('{x}', missing.map((d) => `${d}. ${t.stages[d - 1]}`).join(', '))}</span></div>
                  : run?.status === 'approved' ? null
                  : list.length === 0 ? <p className="note">{t.noPrompt}</p>
                  : <StageRunner stage={n} prompts={list.map((p) => ({ id: p.id, name: p.name, version: p.version, placeholders: p.placeholders }))} labels={{ template: t.template, run: run ? t.rerun : t.run, running: t.running, errMissing: t.errMissing, errUpstream: t.errUpstream, errFailed: t.errFailed }} initial={n === 1 && taken ? taken : undefined} initialNote={t.fromIdea} />}
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}
