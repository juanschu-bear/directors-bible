import { ratios } from '@/lib/film-format'
import Link from 'next/link'
import type { CSSProperties, ReactNode } from 'react'
import { SubmitButton } from '@/components/SubmitButton'
import { MENU_PATH, STATIONS, labelText } from '@/lib/menu'
import type { StartData, StartFilm, Need, Run } from '@/lib/start-shared'
import type de from '@/app/[lang]/dictionaries/de.json'

type Dict = typeof de
/** The server actions the page works with, handed in so the page can be looked at with sample data too. */
export type StartActions = {
  goTo: (projectId: string, target: string, lang: string) => Promise<void>
  create: (lang: string, form: FormData) => Promise<void>
  rename: (id: string, form: FormData) => Promise<void>
  archive: (id: string) => Promise<void>
  restore: (id: string) => Promise<void>
  develop: (ref: string, lang: string) => Promise<void>
}

const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''))
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`
const CHECK = <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
const ARROW = <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5L10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>

/** "2 minutes ago", "yesterday": the time something started, in words of the page's language. */
function ago(iso: string, lang: string, now: number) {
  const s = Math.round((new Date(iso).getTime() - now) / 1000), rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' })
  const steps: [number, Intl.RelativeTimeFormatUnit][] = [[60, 'second'], [3600, 'minute'], [86400, 'hour'], [604800, 'day'], [Infinity, 'week']]
  const div: Record<string, number> = { second: 1, minute: 60, hour: 3600, day: 86400, week: 604800 }
  const [, unit] = steps.find(([lim]) => Math.abs(s) < lim)!
  return rtf.format(Math.round(s / div[unit]), unit)
}

/**
 * The start page above all films. On top the film you were in, then what waits for you, what runs and what it costs.
 * Below, 2 separate parts: what you produce (films and their cuts) and what you learn from (other videos, your hooks, your knowledge).
 */
export function StartView({ lang, dict, data, actions }: { lang: string; dict: Dict; data: StartData; actions: StartActions }) {
  const now = data.now, t = dict.start, r = dict.rail, nf = new Intl.NumberFormat(lang)
  const df = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' })
  // A page of the open film is a plain link; a page of another film first opens that film.
  const go = (f: { id: string; active?: boolean }, path: string, className: string, label: ReactNode, aria?: string) => f.active
    ? <Link className={className} href={`/${lang}${path}`} aria-label={aria}>{label}</Link>
    : <form action={actions.goTo.bind(null, f.id, path, lang)} className="sp-go-form"><SubmitButton className={className}>{aria ? <><span className="sr-only">{aria}</span>{label}</> : label}</SubmitButton></form>
  const activeIds = new Set(data.films.filter((f) => f.active).map((f) => f.id))
  const own = (projectId: string) => ({ id: projectId, active: activeIds.has(projectId) })

  const track = (f: StartFilm, big: boolean) => (
    <ol className={`sp-track${big ? '' : ' small'}`}>
      {STATIONS.map((s) => {
        const st = f.standing.stations[s.key], state = st.state === 'done' ? 'done' : f.standing.current === s.key ? 'now' : 'open'
        return <li key={s.key} className={`${s.tone} ${state}`}><i aria-hidden="true">{state === 'done' ? CHECK : null}</i><b>{dict.nav.groups[s.key]}</b>{big && <span>{labelText(st.label, r)}</span>}</li>
      })}
    </ol>
  )
  const where = (f: StartFilm) => f.standing.current ? `${dict.nav.groups[f.standing.current]} · ${labelText(f.standing.stations[f.standing.current].label, r)}` : r.exported

  const hero = data.hero
  const heroBlock = hero ? (
    <section className="sp-hero">
      <div className="sp-cover">{hero.cover ? <img src={hero.cover} alt="" /> : <span className="sp-nocover" aria-hidden="true"></span>}</div>
      <div className="sp-hero-text">
        <p className="sp-kicker">{t.continue}</p>
        <h1>{hero.title}</h1>
        <p className="sp-meta">{hero.shots > 0 ? fill(r.meta, { n: hero.shots, s: clock(hero.seconds) }) : t.noShots} · {fill(t.since, { d: df.format(new Date(hero.createdAt)) })}</p>
        {track(hero, true)}
        <div className="sp-acts">
          {hero.standing.next && go(hero, MENU_PATH[hero.standing.next.item], 'btn primary', r[hero.standing.next.id])}
          {go(hero, MENU_PATH.board, 'btn ghost sp-glass', t.openFilm)}
        </div>
      </div>
    </section>
  ) : (
    <section className="sp-hero sp-welcome">
      <div className="sp-hero-text"><h1>{t.welcomeTitle}</h1><p className="sp-meta">{t.welcomeText}</p><div className="sp-acts"><a className="btn primary" href="#new-film">{t.welcomeBtn}</a></div></div>
    </section>
  )

  const needText = (n: Need) => {
    const one = n.n === 1, k = n.kind
    return fill(k === 'review' ? (one ? t.review1 : t.review) : k === 'fix' ? (one ? t.fix1 : t.fix) : k === 'decide' ? (one ? t.decide1 : t.decide) : (one ? t.versions1 : t.versions), { n: n.n })
  }
  const runText = (x: Run) => x.kind === 'cut' ? t.runCut : x.kind === 'other' ? t.runOther : fill(x.kind === 'clip' ? t.runClip : t.runImage, { n: x.shot ?? '?' })
  const thumb = (src: string | null) => src ? <img src={src} alt="" loading="lazy" /> : <span className="sp-ph" aria-hidden="true"></span>

  const credits = data.credits, share = credits.limit > 0 ? Math.min(1, credits.used / credits.limit) : 0
  const month = new Intl.DateTimeFormat(lang, { month: 'long' }).format(new Date(now))

  return (
    <section className="screen sp" id="start">
      <div className="wrap sp-wrap">
        {heroBlock}

        <div className="sp-row3">
          <article className="sp-panel c-coral">
            <header><h2>{t.needs}</h2>{data.needs.length > 0 && <em>{data.needs.reduce((n, x) => n + x.n, 0)}</em>}</header>
            {data.needs.length === 0 ? <p className="sp-empty">{t.needsNone}</p> : (
              <ul className="sp-items">
                {data.needs.map((n) => (
                  <li key={`${n.projectId}-${n.kind}`}>{thumb(n.thumb)}<div><b>{needText(n)}</b><span>{n.project}{n.kind === 'fix' ? ` · ${t.fixNote}` : ''}</span></div>{go(own(n.projectId), n.path, 'sp-arrow', ARROW, t.look)}</li>
                ))}
              </ul>
            )}
          </article>

          <article className="sp-panel c-teal">
            <header><h2>{t.runs}</h2>{data.runs.length > 0 && <em className="sp-live">{data.runs.length + data.more}</em>}</header>
            {data.runs.length === 0 ? <p className="sp-empty">{t.runsNone}</p> : (
              <ul className="sp-items">
                {data.runs.map((x, i) => (
                  <li key={i}>{thumb(x.thumb)}<div><b>{runText(x)}</b><span>{x.kind === 'cut' ? `${x.project} · ${x.title}` : `${x.project} · ${fill(t.started, { t: ago(x.since, lang, now) })}`}</span><s className="sp-bar" aria-hidden="true"></s></div>{x.kind === 'cut' && go(own(x.projectId), x.path, 'sp-pill', t.watch)}</li>
                ))}
                {data.more > 0 && <li className="sp-more">{fill(t.more, { n: data.more })}</li>}
              </ul>
            )}
          </article>

          <article className="sp-panel c-brass">
            <header><h2>{fill(t.credits, { m: month })}</h2></header>
            <div className="sp-ring-row">
              <div className="sp-ring" style={{ '--p': share } as CSSProperties}><b>{nf.format(credits.used)}</b><span>{credits.limit > 0 ? fill(t.of, { n: nf.format(credits.limit) }) : t.noLimit}</span></div>
              <ul className="sp-spend">
                {credits.films.slice(0, 3).map((f) => <li key={f.id}><span>{f.title}</span><i style={{ '--w': credits.used > 0 ? f.used / credits.used : 0 } as CSSProperties}></i><b>{nf.format(f.used)}</b></li>)}
              </ul>
            </div>
            <p className="sp-foot">{t.creditsNote}</p>
          </article>
        </div>

        <section className="sp-zone sp-prod" id="films">
          <header className="sp-zh"><div><h2>{t.produce}</h2><p>{t.produceText}</p></div></header>
          <div className="sp-films">
            {data.films.map((f) => (
              <article key={f.id} className={`sp-film${f.active ? ' is-open' : ''}`}>
                <div className="sp-fc">{f.cover ? <img src={f.cover} alt="" loading="lazy" /> : <span className="sp-nocover" aria-hidden="true"></span>}{f.active && <em>{t.openBadge}</em>}</div>
                <div className="sp-fb">
                  <h3>{f.title}</h3>
                  <p>{where(f)}</p>
                  {track(f, false)}
                  <div className="sp-fa">
                    {go(f, MENU_PATH.board, f.active ? 'btn primary' : 'btn ghost', f.active ? t.goOn : t.open)}
                    <details className="sp-more-menu">
                      <summary>{dict.projects.more}</summary>
                      <form action={actions.rename.bind(null, f.id)}><input className="input" name="title" defaultValue={f.title} aria-label={dict.projects.name} required maxLength={200} /><SubmitButton>{dict.projects.rename}</SubmitButton></form>
                      {data.films.length > 1 && <form action={actions.archive.bind(null, f.id)}><SubmitButton>{dict.projects.archive}</SubmitButton></form>}
                    </details>
                  </div>
                </div>
              </article>
            ))}
            <article className="sp-film sp-new" id="new-film">
              <div className="sp-fb">
                <h3>{dict.projects.newTitle}</h3>
                <p>{dict.projects.newText}</p>
                <form action={actions.create.bind(null, lang)} className="sp-new-form">
                  <div className="field"><label htmlFor="sp-title">{dict.projects.name}</label><input className="input" id="sp-title" name="title" required maxLength={200} /></div>
                  <div className="field"><label htmlFor="sp-sec">{dict.projects.length}</label><input className="input" id="sp-sec" name="seconds" type="number" min={5} max={3600} step={1} placeholder="90" /></div>
                  <div className="field"><label htmlFor="sp-format">{dict.series.format}</label>
                    <select className="input" id="sp-format" name="format" defaultValue="16:9">
                      {ratios.map(r => <option key={r} value={r}>{dict.series.formats[r]}</option>)}
                    </select>
                  </div>
                  <SubmitButton className="btn primary">{dict.projects.createBtn}</SubmitButton>
                </form>
              </div>
            </article>
          </div>

          <div className="sp-ready">
            <h3>{t.ready}</h3>
            {data.ready.length === 0 ? <p className="sp-empty">{t.readyNone}</p> : (
              <ul className="sp-versions">
                {data.ready.map((v) => (
                  <li key={v.id}>
                    {go(own(v.projectId), MENU_PATH.gallery, 'sp-vlink', <><span className={`sp-vt${v.format === '9:16' ? ' tall' : ''}`}>{v.thumb ? <img src={v.thumb} alt="" loading="lazy" /> : <span className="sp-ph" aria-hidden="true"></span>}<span className="sp-dur">{clock(v.seconds)}</span></span><b>{v.title}</b><small>{[v.project, v.format, v.subtitles !== 'none' ? t.withSubs : '', v.music ? t.withMusic : ''].filter(Boolean).join(' · ')}</small></>)}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {data.archived.length > 0 && (
            <details className="sp-archive">
              <summary>{fill(t.archive, { n: data.archived.length })}</summary>
              <ul>{data.archived.map((f) => <li key={f.id}><span>{f.title}</span><form action={actions.restore.bind(null, f.id)}><SubmitButton>{dict.projects.restore}</SubmitButton></form></li>)}</ul>
            </details>
          )}
        </section>

        <section className="sp-zone sp-learn">
          <header className="sp-zh"><div><h2>{t.learn}</h2><p>{t.learnText}</p></div></header>
          <div className="sp-lgrid">
            <article className="sp-panel c-brass">
              <header><h3>{dict.nav.inspiration}</h3><Link href={`/${lang}/inspiration`}>{t.openLink}</Link></header>
              <p className="sp-sub">{t.inspirationSub}{data.learn.inspirations > 0 && ` · ${fill(data.learn.inspirations === 1 ? t.inspCount1 : t.inspCount, { n: data.learn.inspirations })}`}</p>
              {data.learn.newest ? (
                <ul className="sp-items"><li><span className="sp-ph" aria-hidden="true"></span><div><b>{data.learn.newest.title}</b><span>{fill(data.learn.newest.ideas === 1 ? t.insp1 : t.insp, { n: data.learn.newest.ideas })} · {ago(data.learn.newest.at, lang, now)}</span></div>{go(own(data.learn.newest.projectId), `/inspiration?show=${data.learn.newest.id}#i-${data.learn.newest.id}`, 'sp-arrow', ARROW, t.look)}</li></ul>
              ) : <p className="sp-empty">{t.inspNone}</p>}
            </article>

            <article className="sp-panel c-coral">
              <header><h3>{dict.nav.hooks}</h3><Link href={`/${lang}/hooks`}>{t.openLink}</Link></header>
              <p className="sp-sub">{t.hooksSub}{data.learn.hooks > 0 && ` · ${fill(t.hooksCount, { n: data.learn.hooks })}`}</p>
              {data.learn.strongest ? (
                <div className="sp-hook">
                  {data.learn.strongest.thumb ? <img src={data.learn.strongest.thumb} alt="" loading="lazy" /> : <span className="sp-ph tall" aria-hidden="true"></span>}
                  <div><q>{data.learn.strongest.line}</q><p><b>{fill(t.views, { n: nf.format(data.learn.strongest.views ?? 0) })}</b>{data.learn.strongest.form && <span className="sp-tag">{dict.hooks.forms[data.learn.strongest.form]}</span>}</p></div>
                </div>
              ) : <p className="sp-empty">{t.hooksNone}</p>}
              {data.learn.topForm && <p className="sp-fact"><b>{fill(t.topForm, { f: dict.hooks.forms[data.learn.topForm.form] })}</b> {fill(t.topFormText, { m: nf.format(Math.round(data.learn.topForm.mid)), n: data.learn.topForm.count })}</p>}
            </article>

            <article className="sp-panel c-teal">
              <header><h3>{dict.nav.knowledge}</h3><Link href={`/${lang}/knowledge`}>{t.openLink}</Link></header>
              <p className="sp-sub">{t.knowledgeSub}{data.learn.knowledge > 0 && ` · ${fill(data.learn.knowledge === 1 ? t.knowledgeCount1 : t.knowledgeCount, { n: data.learn.knowledge })}`}</p>
              {data.learn.notes.length > 0 ? (
                <ul className="sp-items">{data.learn.notes.map((n) => <li key={n.id}><span className="sp-ph doc" aria-hidden="true"></span><div><b>{n.title}</b>{n.category && <span>{n.category}</span>}</div></li>)}</ul>
              ) : <p className="sp-empty">{t.knowledgeNone}</p>}
            </article>
          </div>

          <div className="sp-bridge">
            <div className="sp-bh"><h3>{t.ideas}</h3><p>{t.ideasText}</p></div>
            {data.ideas.length === 0 ? <p className="sp-empty">{t.ideasNone}</p> : (
              <ul className="sp-items">
                {data.ideas.map((i) => (
                  <li key={i.ref} className="has-pill"><span className="sp-ph" aria-hidden="true"></span><div><b>{i.title}</b><span>{fill(t.from, { t: i.source })} · {ago(i.at, lang, now)}</span></div><form action={actions.develop.bind(null, i.ref, lang)} className="sp-go-form"><SubmitButton className="sp-pill">{t.develop}</SubmitButton></form></li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </section>
  )
}
