import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { requireUser } from '@/lib/auth'
import { adminClient } from '@/lib/supabase/admin'
import { listJobs, listModels, creditLedger } from '@/lib/production'
import { listShots } from '@/lib/shots'
import { PostButton } from '@/components/PostButton'
import { AutoRefresh } from '@/components/AutoRefresh'
import { saveLimit, savePrices, recover, settle } from './actions'
import { awaitsDecision } from '@/lib/start-shared'

export const instant = false

export default async function ProductionPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.production
  const { userId } = await requireUser()
  const [{ data: conn }, models, ledger, jobs, shots] = await Promise.all([
    adminClient().from('buzzy_connections').select('status,expires_at,updated_at').eq('user_id', userId).maybeSingle(),
    listModels(), creditLedger(), listJobs(), listShots(),
  ])
  // What Buzzy answered to the last calls. Read-only, so a failed job can be explained without paying for another run.
  const { data: relays } = await adminClient().from('buzzy_relay_calls').select('id,tool,status,response,created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(8)
  // The supervisor's reasons per attempt, so a second attempt is never a mystery.
  const tryIds = jobs.flatMap((j) => j.tries.map((x) => x.id))
  const { data: checks } = tryIds.length ? await adminClient().from('supervisor_runs').select('try_id,status,result').eq('user_id', userId).in('try_id', tryIds) : { data: [] }
  const { data: ruleNames } = await adminClient().from('bible_rules').select('id,name').eq('user_id', userId)
  const ruleName = (id: string) => id === 'composition' ? t.ruleComposition : id === 'artifacts' ? t.ruleArtifacts : id === 'cuts' ? t.ruleCuts : id === 'figures' ? t.ruleFigures : id === 'headcount' ? t.ruleHeadcount : id === 'idle' ? t.ruleIdle : id === 'action' ? t.ruleAction : ruleNames?.find((r) => r.id === id)?.name ?? id
  const verdictOf = (tryId: string) => (checks ?? []).find((c) => c.try_id === tryId)?.result as { verdict?: string; checks?: { ruleId: string; result: string; note: string }[] } | null | undefined
  const relayText = (r: unknown) => { const c = (r as { result?: { content?: { text?: string }[]; isError?: boolean }; error?: { message?: string } } | null); return (c?.error?.message ?? c?.result?.content?.map((x) => x.text ?? '').join(' ') ?? '').slice(0, 600) }
  const status = conn?.status ?? 'disconnected'
  const nf = new Intl.NumberFormat(lang)
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  const synced = models.map((m) => m.synced_at).sort().at(-1)
  const active = jobs.some((j) => ['queued', 'running', 'submitting', 'executing', 'polling', 'checking', 'retry_ready'].includes(j.status))
  const jobChip = (s: string, done = false): [string, string] => s === 'complete' ? ['frei', dict.still.frei] : s === 'needs_juan' ? (done ? ['frei', t.settle] : ['korrigieren', t.needsJuan]) : s === 'failed' ? ['korrigieren', t.failed] : s === 'quoted' ? ['offen', s] : ['prompt', t.working]
  const priced = models.filter((m) => m.spec.prices.length > 0).length
  const shotNo = (id: string | null) => shots.find((s) => s.id === id)?.no
  // A failed attempt whose shot got an approved image anyway, or one marked done, is history: shown folded away, not as open work.
  const approved = new Set(shots.filter((s) => s.stillStatus === 'frei').map((s) => s.id))
  const settledJob = (j: (typeof jobs)[number]) => j.status === 'needs_juan' && !awaitsDecision(j, approved)
  const openJobs = jobs.filter((j) => !settledJob(j)), settledJobs = jobs.filter(settledJob)

  const jobRows = (list: typeof jobs) => (
    <>
      {list.map((j) => {
                  const [cls, label] = jobChip(j.status, settledJob(j))
                  const no = shotNo(j.shot_id)
                  return (
                    <div className="r" key={j.id}>
                      <span className="no">{j.kind === 'clip' ? t.kClip : t.kImage}</span>
                      <span className="t">{no ? <Link href={`/${lang}/shots/${no}`}>Shot {no}</Link> : j.model} · {j.model} · {t.attempt.replace('{a}', String(Math.max(1, j.attempt))).replace('{m}', String(j.max_attempts))}</span>
                      <span className="z d">{nf.format(j.credits)}</span>
                      <span className="z s">{df.format(new Date(j.created_at))}</span>
                      <span className={`chip s-${cls}`}>{label}</span>
                      {j.tries.length > 0 && (
                        <details style={{ gridColumn: '1 / -1' }}>
                          <summary className="note" style={{ cursor: 'pointer' }}>{t.checkTitle}</summary>
                          {[...j.tries].sort((a, b) => (a.job_attempt ?? 0) - (b.job_attempt ?? 0)).map((x) => {
                            const v = verdictOf(x.id)
                            const bad = (v?.checks ?? []).filter((c) => c.result !== 'pass')
                            return (
                              <div key={x.id} className="note" style={{ marginTop: 8 }}>
                                <b>{t.attemptNo.replace('{a}', String(x.job_attempt ?? 1))}:</b> {!v ? t.checkPending : v.verdict === 'pass' ? t.checkPass : t.checkFix}
                                {bad.map((c) => <div key={c.ruleId}>{c.result === 'fail' ? '✕' : '?'} {ruleName(c.ruleId)}: {c.note}</div>)}
                              </div>
                            )
                          })}
                        </details>
                      )}
                      {j.error && <span className="note" style={{ gridColumn: '1 / -1', color: 'var(--coral)' }}>{t.errors[j.error as keyof typeof t.errors] ?? j.error}</span>}
                      {j.status === 'needs_juan' && !settledJob(j) && <form action={settle.bind(null, j.id)} style={{ gridColumn: '1 / -1', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}><SubmitButton className="btn ghost" style={{ fontSize: '.85rem' }}>{t.settle}</SubmitButton><span className="note">{t.settleHint}</span></form>}
                      {j.settled_at && <span className="note" style={{ gridColumn: '1 / -1' }}>{t.settled.replace('{d}', df.format(new Date(j.settled_at)))}</span>}
                      {j.status === 'needs_juan' && j.error === 'submission_uncertain_do_not_retry' && <form action={recover.bind(null, j.id)} style={{ gridColumn: '1 / -1' }}><SubmitButton className="btn ghost" style={{ fontSize: '.85rem' }}>{t.recover}</SubmitButton></form>}
                    </div>
                  )
                })}
    </>
  )

  return (
    <section className="screen" id="production">
      <div className="wrap" style={{ paddingTop: 48 }}>
        {active && <AutoRefresh seconds={8} />}
        <div className="head"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        <div className="shotgrid">
          <div className="stack">
            <article className="panel block">
              <div className="top2"><h2>{t.jobs}</h2></div>
              {jobs.length === 0 && <p className="note">{t.jobsNone}</p>}
              <div className="panel rows" style={{ boxShadow: 'none' }}>
                {jobRows(openJobs)}
              </div>
              {settledJobs.length > 0 && (
                <details style={{ marginTop: 12 }}>
                  <summary className="note" style={{ cursor: 'pointer' }}>{t.showSettled.replace('{n}', String(settledJobs.length))}</summary>
                  <div className="panel rows" style={{ boxShadow: 'none', marginTop: 8 }}>{jobRows(settledJobs)}</div>
                </details>
              )}
            </article>
            <details className="panel block">
              <summary style={{ cursor: 'pointer' }}><strong>{t.diag}</strong> <span className="note">{t.diagLead}</span></summary>
              {(relays ?? []).length === 0 && <p className="note">{t.diagNone}</p>}
              {(relays ?? []).map((r) => (
                <p className="note" key={r.id} style={{ overflowWrap: 'anywhere' }}><b>{r.tool}</b> · {r.status} · {df.format(new Date(r.created_at))}<br />{relayText(r.response) || t.diagEmpty}</p>
              ))}
            </details>
            <article className="panel block" id="prices">
              <div className="top2"><h2>{t.prices}</h2><span className={`chip s-${priced === 0 ? 'offen' : 'frei'}`}>{t.pricedCount.replace('{n}', String(priced)).replace('{m}', String(models.length))}</span></div>
              <p className="note">{t.pricesLead}</p>
              {models.length === 0 && <p className="note">{t.modelsNone}</p>}
              {models.map((m) => (
                <details className="panel sp" key={m.id} style={{ boxShadow: 'none' }}>
                  <summary style={{ cursor: 'pointer', display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
                    <strong>{m.name}</strong>
                    <span className="note">{m.kind === 'clip' ? t.kClip : t.kImage}</span>
                    <span className={`chip s-${m.spec.prices.length ? 'frei' : 'offen'}`} style={{ marginLeft: 'auto' }}>{m.spec.prices.length ? t.priceSet.replace('{n}', String(m.spec.prices.length)).replace('{m}', String(m.spec.resolutions.length)) : t.priceMissing}</span>
                  </summary>
                  <form action={savePrices} style={{ display: 'grid', gap: 12, marginTop: 14 }}>
                    <input type="hidden" name="model" value={m.id} />
                    {m.spec.resolutions.map((r) => {
                      const cur = m.spec.prices.find((x) => x.resolution === r)
                      return (
                        <div key={r} style={{ display: 'flex', gap: 12, alignItems: 'end', flexWrap: 'wrap' }}>
                          <div className="field" style={{ flex: '1 1 140px' }}><label htmlFor={`c-${m.id}-${r}`}>{t.priceFor.replace('{r}', r)}</label><input className="input" id={`c-${m.id}-${r}`} name={`credits:${r}`} type="number" min={0} step="any" defaultValue={cur?.credits ?? ''} placeholder={t.pricePlaceholder} /></div>
                          {m.kind === 'clip'
                            ? <div className="field" style={{ flex: '1 1 160px' }}><label htmlFor={`p-${m.id}-${r}`}>{t.pricePer}</label><select className="input" id={`p-${m.id}-${r}`} name={`per:${r}`} defaultValue={cur?.per ?? 'second'}><option value="second">{t.perSecond}</option><option value="generation">{t.perGeneration}</option></select></div>
                            : <span className="note" style={{ flex: '1 1 160px', paddingBottom: 12 }}>{t.perImage}</span>}
                        </div>
                      )
                    })}
                    <div><SubmitButton className="btn ghost">{t.savePrices}</SubmitButton></div>
                  </form>
                </details>
              ))}
            </article>
            <p className="note">{t.caveat}</p>
          </div>
          <aside className="sidepanel">
            <div className="panel sp" style={{ display: 'grid', gap: 12 }}>
              <h3>{t.buzzy}</h3>
              <div><span className={`chip s-${status === 'connected' ? 'frei' : status === 'disconnected' ? 'offen' : 'korrigieren'}`}>{status === 'connected' ? t.connected : status === 'disconnected' ? t.disconnected : t.reconnect}</span></div>
              {/* The connect page is an API route that starts the Buzzy sign-in. */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              {status !== 'connected' && <a className="btn primary" href={`/api/buzzy/connect?lang=${lang}`}>{t.connect}</a>}
              {status === 'connected' && <PostButton url="/api/buzzy/disconnect" label={t.disconnect} busyLabel="…" errorLabel={t.failed} />}
            </div>
            <div className="panel sp" style={{ display: 'grid', gap: 12 }}>
              <h3>{t.models}</h3>
              <p className="note">{models.length === 0 ? t.modelsNone : t.modelsCount.replace('{n}', String(models.length)).replace('{d}', synced ? df.format(new Date(synced)) : '')}</p>
              <PostButton url="/api/production" body={{ action: 'syncModels' }} label={t.sync} busyLabel="…" errorLabel={t.failed} />
            </div>
            <form className="panel sp" action={saveLimit} style={{ display: 'grid', gap: 12 }}>
              <h3>{t.credits}</h3>
              <p className="note">{t.used.replace('{u}', nf.format(ledger.used)).replace('{l}', nf.format(ledger.limit))}</p>
              {ledger.limit === 0 && <p className="note" style={{ color: 'var(--coral)' }}>{t.limitZero}</p>}
              <div className="field"><label htmlFor="limit">{t.limit}</label><input className="input" id="limit" name="limit" type="number" min={0} step={100} defaultValue={ledger.limit} /></div>
              <SubmitButton className="btn ghost">{t.saveLimit}</SubmitButton>
            </form>
          </aside>
        </div>
      </div>
    </section>
  )
}
