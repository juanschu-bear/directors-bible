import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { requireUser } from '@/lib/auth'
import { adminClient } from '@/lib/supabase/admin'
import { listJobs, listModels, creditLedger } from '@/lib/production'
import { listShots } from '@/lib/shots'
import { PostButton } from '@/components/PostButton'
import { AutoRefresh } from '@/components/AutoRefresh'
import { saveLimit } from './actions'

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
  const status = conn?.status ?? 'disconnected'
  const nf = new Intl.NumberFormat(lang)
  const df = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' })
  const synced = models.map((m) => m.synced_at).sort().at(-1)
  const active = jobs.some((j) => ['queued', 'running', 'submitted', 'polling'].includes(j.status))
  const jobChip = (s: string): [string, string] => s === 'complete' ? ['frei', dict.still.frei] : s === 'needs_juan' ? ['korrigieren', t.needsJuan] : s === 'failed' ? ['korrigieren', t.failed] : s === 'quoted' ? ['offen', s] : ['prompt', t.working]
  const shotNo = (id: string | null) => shots.find((s) => s.id === id)?.no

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
                {jobs.map((j) => {
                  const [cls, label] = jobChip(j.status)
                  const no = shotNo(j.shot_id)
                  return (
                    <div className="r" key={j.id}>
                      <span className="no">{j.kind === 'clip' ? t.kClip : t.kImage}</span>
                      <span className="t">{no ? <Link href={`/${lang}/shots/${no}`}>Shot {no}</Link> : j.model} · {j.model} · {t.attempt.replace('{a}', String(Math.max(1, j.attempt))).replace('{m}', String(j.max_attempts))}{j.error ? ` · ${j.error}` : ''}</span>
                      <span className="z d">{nf.format(j.credits)}</span>
                      <span className="z s">{df.format(new Date(j.created_at))}</span>
                      <span className={`chip s-${cls}`}>{label}</span>
                    </div>
                  )
                })}
              </div>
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
              <button className="btn ghost" type="submit">{t.saveLimit}</button>
            </form>
          </aside>
        </div>
      </div>
    </section>
  )
}
