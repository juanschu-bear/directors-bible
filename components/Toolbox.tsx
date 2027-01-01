import Link from 'next/link'
import { SHOWS, energyOf, openDrawers, works, type OpenDrawer, type Show, type ToolAccess, type ToolStatus } from '@/lib/toolbox'
import { PhoneDemo, ToolDemo } from './ToolDemo'
import { ToolUse } from './ToolUse'
import type de from '@/app/[lang]/dictionaries/de.json'

type T = typeof de.toolbox
type Names = Record<string, string>
const fill = (s: string, x: Record<string, string | number>) => Object.entries(x).reduce((a, [k, val]) => a.replace(`{${k}}`, String(val)), s)
const PLUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
const GO = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
const idOf = (key: string) => `tb-${key}`

/** The toolbox as a page: 7 open drawers, each tool with a moving example from an own recording, whether it works today, and the way into an order. Plain links and markup; only taking a tool into an order needs JavaScript. */
export function Toolbox({ lang, t, access, show, styleNames, styleNotes }: { lang: string; t: T; access: ToolAccess; show: Show; styleNames: Names; styleNotes: Names }) {
  const all = openDrawers(access), shown = openDrawers(access, show).filter((d) => d.tools.length + d.styles.length > 0)
  const total = all.reduce((n, d) => n + d.total, 0), now = all.reduce((n, d) => n + d.now, 0)
  const amount: Record<Show, number> = { all: total, now, later: total - now }
  const base = `/${lang}/toolbox`
  const words = t.items as Record<string, { title: string; text: string; note: string; wish: string }>
  const count = (d: OpenDrawer) => (d.now === d.total ? fill(t.allNow, { n: d.total }) : d.now ? fill(t.count, { a: d.now, n: d.total }) : fill(t.none, { n: d.total }))
  // The key names only the signs that occur.
  const used = (['on', 'always', 'cost', 'setup', 'soon'] as ToolStatus[]).filter((s) => all.some((d) => d.tools.some((x) => x.status === s)))

  const card = (d: OpenDrawer, x: { id: string; status: ToolStatus }) => {
    const w = words[x.id]
    return (
      <article key={x.id} className={`tb-card s-${d.shape} ${works(x.status) ? 'now' : 'later'}`}>
        <div className="tb-demo"><ToolDemo id={x.id} wide={d.shape === 'wide'} /></div>
        <div className="tb-tx">
          <h3>{w.title}</h3><p>{w.text}</p>{w.note && <em>{w.note}</em>}
          <div className="tb-row">
            <span className={`tb-st ${x.status}`}>{t.status[x.status]}</span>
            {x.status === 'on' && w.wish && <ToolUse className="tb-use" wish={w.wish} lang={lang} label={fill(t.useLabel, { x: w.title })}>{PLUS}{t.use}</ToolUse>}
            {x.status === 'cost' && <Link className="tb-use" href={`/${lang}/gallery`}>{t.toGallery}{GO}</Link>}
          </div>
        </div>
      </article>
    )
  }

  return (
    <section className="screen tbx" id="toolbox">
      <div className="tb-hero"><div className="wrap">
        <div>
          <h1>{t.title}</h1><p className="lead">{t.lead}</p>
          <dl className="tb-legend">{used.map((s) => <div key={s}><dt className={`tb-st ${s}`}>{t.status[s]}</dt><dd>{t.legend[s]}</dd></div>)}</dl>
        </div>
        <figure><PhoneDemo /><figcaption>{t.phone}</figcaption></figure>
      </div></div>

      <div className="wrap">
        <nav className="tb-show" aria-label={t.showLabel}>{SHOWS.map((s) => <Link key={s} href={s === 'all' ? base : `${base}?show=${s}`} scroll={false} aria-current={s === show ? 'true' : undefined}>{t.show[s]}<small>{amount[s]}</small></Link>)}</nav>
        <nav className="tb-nav" aria-label={t.drawers}>{shown.map((d) => <a key={d.key} className={d.tone} href={`#${idOf(d.key)}`}>{t.short[d.key]}</a>)}</nav>

        {shown.map((d) => (
          <section key={d.key} className={`tb-drawer ${d.tone}`} id={idOf(d.key)}>
            <header className="tb-hd"><h2>{t.drawer[d.key].title}</h2><p>{t.drawer[d.key].text}{d.key === 'open' && <> <Link href={`/${lang}/hooks`}>{t.hooksLink}</Link>.</>}</p><span>{count(all.find((x) => x.key === d.key)!)}</span></header>
            {d.tools.length > 0 && <div className={`tb-grid s-${d.shape}`}>{d.tools.map((x) => card(d, x))}</div>}
            {d.styles.length > 0 && (
              <div className="tb-shelf">
                <header><h3>{fill(t.shelfTitle, { n: d.styles.length })}</h3><p>{t.shelfText}</p></header>
                <div className="tb-styles">{d.styles.map((s) => {
                  const name = styleNames[s] ?? s, e = energyOf(s)
                  return (
                    <ToolUse key={s} className="tb-style" wish={fill(t.styleWish, { s: name })} lang={lang} label={fill(t.useLabel, { x: name })}>
                      <img src={`/series/style-${s}.jpg`} alt="" loading="lazy" width={300} height={534} />
                      <span className="tx"><b>{name}</b><span>{styleNotes[s]}</span><span className="tb-meter"><i>{[1, 2, 3].map((k) => <u key={k} className={k <= e ? 'f' : undefined} />)}</i>{t.energy[String(e) as keyof T['energy']]}</span></span>
                    </ToolUse>
                  )
                })}</div>
              </div>
            )}
          </section>
        ))}

        {show !== 'now' && (
          <section className="tb-no"><h2>{t.not.title}</h2><p>{t.not.text}</p>
            <div>{t.not.items.map((x) => <article key={x.title}><h3>{x.title}</h3><p>{x.text}</p></article>)}</div>
          </section>
        )}
      </div>
    </section>
  )
}
