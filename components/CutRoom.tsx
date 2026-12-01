import Link from 'next/link'
import { getDictionary, getLocale } from '@/app/[lang]/dictionaries'
import { getCut, listCutSessions } from '@/lib/cut'
import { CutStage } from '@/components/CutStage'
import { clock } from '@/lib/cut-events'
import { AutoRefresh } from '@/components/AutoRefresh'

/** The cutting room: 1 cut on the stage, the saved ones below. Without an id it shows the newest. */
export async function CutRoom({ id }: { id?: string }) {
  const lang = await getLocale()
  const t = (await getDictionary()).cut
  // Until the 2 tables exist, the page says so instead of failing.
  const sessions = await listCutSessions().catch(() => null)
  if (!sessions) return <section className="screen" id="cut"><div className="wrap"><div className="head" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const pick = id ?? sessions[0]?.id
  const cut = pick ? await getCut(pick).catch(() => null) : null
  if (id && !cut) return null
  const date = new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeZone: 'UTC' })
  const state = { live: t.sLive, done: t.sDone, stopped: t.sStopped }
  const chip = { live: 's-korrigieren', done: 's-frei', stopped: 's-offen' }

  return (
    <section className="screen" id="cut">
      <div className="wrap dc-wrap">
        {/* The overview looks for a cut that has just begun, so nobody has to reload to see it start. */}
        {!id && !cut?.session.live && <AutoRefresh seconds={5} />}
        {cut ? <CutStage key={cut.session.id} session={cut.session} initial={cut.events} film={cut.film} lang={lang} t={t} galleryHref={`/${lang}/gallery`} /> : (
          <div className="head" style={{ marginTop: 40 }}>
            <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
            <div className="panel next"><h3>{t.noneTitle}</h3><p>{t.none}</p><div className="row"><Link className="btn primary" href={`/${lang}/gallery#order`}>{t.toOrder}</Link></div></div>
          </div>
        )}
        {sessions.length > 0 && (<>
          <div className="sectitle"><h2>{t.sessions}</h2><p>{t.sessionsNote}</p></div>
          <ul className="dc-list">
            {sessions.map((s) => (
              <li key={s.id}>
                <Link href={`/${lang}/cut/${s.id}`} className={`st-${s.state}`} aria-current={s.id === cut?.session.id ? 'page' : undefined}>
                  <b>{s.title}</b>
                  <span>{date.format(new Date(s.startedAt))} · {t.sSteps.replace('{n}', String(s.events))} · {t.sTook.replace('{x}', clock(s.seconds))}</span>
                  <span className={`chip ${chip[s.state]}`}>{state[s.state]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>)}
      </div>
    </section>
  )
}
