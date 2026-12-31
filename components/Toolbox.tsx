import Link from 'next/link'
import type { CSSProperties } from 'react'
import { SHOWS, energyOf, openDrawers, works, type OpenDrawer, type Show, type ToolAccess, type ToolStatus } from '@/lib/toolbox'
import { ToolUse } from './ToolUse'
import type de from '@/app/[lang]/dictionaries/de.json'

type T = typeof de.toolbox
type Names = Record<string, string>
const fill = (s: string, x: Record<string, string | number>) => Object.entries(x).reduce((a, [k, val]) => a.replace(`{${k}}`, String(val)), s)
const v = (o: Record<string, string | number>) => o as CSSProperties
const PLUS = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
const GO = <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
/** The styles that stand up out of the open drawer. */
const OUT = ['glow', 'split', 'quote', 'number', 'marker'] as const
const idOf = (key: string) => `tb-${key}`

/** The toolbox as a page: a cabinet of 7 drawers, what to show, and every tool with its picture, whether it works today, and the way into an order. Plain links and markup; only taking a tool into an order needs JavaScript. */
export function Toolbox({ lang, t, access, show, styleNames, styleNotes }: { lang: string; t: T; access: ToolAccess; show: Show; styleNames: Names; styleNotes: Names }) {
  const all = openDrawers(access), shown = openDrawers(access, show).filter((d) => d.tools.length + d.styles.length > 0)
  const total = all.reduce((n, d) => n + d.total, 0), now = all.reduce((n, d) => n + d.now, 0)
  const amount: Record<Show, number> = { all: total, now, later: total - now }
  const base = `/${lang}/toolbox`
  const words = t.items as Record<string, { title: string; text: string; note: string; wish: string }>
  const count = (d: OpenDrawer) => (d.now === d.total ? fill(t.allNow, { n: d.total }) : d.now ? fill(t.count, { a: d.now, n: d.total }) : fill(t.none, { n: d.total }))
  // The key above the drawers names only the signs that occur.
  const used = (['on', 'always', 'cost', 'setup', 'soon'] as ToolStatus[]).filter((s) => all.some((d) => d.tools.some((x) => x.status === s)))

  const card = (d: OpenDrawer, x: { id: string; status: ToolStatus }) => {
    const w = words[x.id]
    return (
      <article key={x.id} className={`tb-card ${d.shape} ${works(x.status) ? 'now' : 'later'}`}>
        <div className="tb-demo"><img src={`/series/toolbox/${x.id}.jpg`} alt="" loading="lazy" width={d.shape === 'tall' ? 450 : 800} height={d.shape === 'tall' ? 800 : 450} /></div>
        <div className="tb-tx">
          <span className={`tb-st ${x.status}`}>{t.status[x.status]}</span>
          <h3>{w.title}</h3><p>{w.text}</p>{w.note && <em>{w.note}</em>}
          {x.status === 'on' && w.wish && <ToolUse className="tb-use" wish={w.wish} lang={lang} label={fill(t.useLabel, { x: w.title })}>{PLUS}{t.use}</ToolUse>}
          {x.status === 'cost' && <Link className="tb-use cost" href={`/${lang}/gallery`}>{t.toGallery}{GO}</Link>}
        </div>
      </article>
    )
  }

  return (
    <section className="screen" id="toolbox"><div className="wrap">
      <div className="tb-hero">
        <div>
          <h1>{t.title}</h1><p className="lead">{t.lead}</p>
          <dl className="tb-legend">{used.map((s) => <div key={s}><dt className={`tb-st ${s}`}>{t.status[s]}</dt><dd>{t.legend[s]}</dd></div>)}</dl>
        </div>
        <nav className="tb-cab" aria-label={t.drawers}><div className="tb-box"><span className="tb-side" /><span className="tb-top" />
          {all.map((d) => (
            <a key={d.key} className={`tb-dr ${d.tone}${d.styles.length ? ' out' : ''}`} href={shown.some((x) => x.key === d.key) ? `#${idOf(d.key)}` : `${base}#${idOf(d.key)}`}>
              {d.styles.length > 0 && <><span className="fl" /><span className="wl" /><span className="wr" /><span className="cards">{OUT.map((s) => <i key={s} style={v({ '--img': `url(/series/style-${s}.jpg)` })} />)}</span></>}
              <span className="f"><b>{t.short[d.key]}</b><small>{count(d)}</small><i /></span>
            </a>
          ))}
        </div></nav>
      </div>

      <div className="tb-bar">
        <nav className="tb-show" aria-label={t.showLabel}>{SHOWS.map((s) => <Link key={s} href={s === 'all' ? base : `${base}?show=${s}`} scroll={false} aria-current={s === show ? 'true' : undefined}>{t.show[s]}<small>{amount[s]}</small></Link>)}</nav>
        <nav className="tb-nav" aria-label={t.drawers}>{shown.map((d) => <a key={d.key} className={d.tone} href={`#${idOf(d.key)}`}>{t.short[d.key]}</a>)}</nav>
      </div>

      {shown.map((d) => (
        <section key={d.key} className={`tb-drawer ${d.tone}`} id={idOf(d.key)}>
          <header className="tb-hd"><div><h2>{t.drawer[d.key].title}</h2><p>{t.drawer[d.key].text}{d.key === 'open' && <> <Link href={`/${lang}/hooks`}>{t.hooksLink}</Link>.</>}</p></div><span>{count(all.find((x) => x.key === d.key)!)}</span></header>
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
          {d.tools.length > 0 && <div className={`tb-grid ${d.shape}`}>{d.tools.map((x) => card(d, x))}</div>}
        </section>
      ))}
    </div></section>
  )
}
