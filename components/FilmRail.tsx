'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ReactNode } from 'react'
import { MENU_PATH, isStart, locate, type MenuItem, type StationKey } from '@/lib/menu'

export type RailStation = { key: StationKey; tone: string; name: string; status: string; done: boolean; /** The film stands here: the first station that is not finished. */ current: boolean; items: { item: MenuItem; label: string }[] }
export type RailLabels = { home: string; start: string; startHint: string; homeHint: string; stations: string; menu: string; close: string; done: string; here: string }
type Props = { lang: string; stations: RailStation[]; labels: RailLabels; /** The film's next step, shown in the station where the film stands while you work inside a station. */ next?: { item: MenuItem; label: string } | null }

const HOME_TONE = 'c-slate'
/** The film's overview is drawn as a film frame; the house belongs to the start page above all films. */
const FILM = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><rect x="2.5" y="4" width="15" height="12" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.8" /><path d="M6 4v12M14 4v12M2.5 8h3.5M2.5 12h3.5M14 8h3.5M14 12h3.5" stroke="currentColor" strokeWidth="1.5" /></svg>
const HOUSE = <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M3.5 9.2 10 3.8l6.5 5.4V16a1 1 0 0 1-1 1h-3.3v-4.6H7.8V17H4.5a1 1 0 0 1-1-1z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>

/**
 * The menu is the way of the film: the overview, then 4 stations that each say how far they are.
 * Wide screens show all of them in 1 rail, each station with all its pages beneath it. Narrow screens show 1 card with the station you are in, which opens the whole list.
 * Both are plain links and work without JavaScript; the page you are on is marked on the server render too.
 */
export function FilmRail({ lang, stations, labels, next, foot }: Props & { foot: ReactNode }) {
  const pathname = usePathname()
  const at = locate(pathname, lang)
  const href = (item: MenuItem) => `/${lang}${MENU_PATH[item]}`
  const onHome = at.item === 'board'
  const onStart = isStart(pathname, lang)
  // On a page outside the stations, the card shows where the film stands.
  const shown = stations.find((s) => s.key === at.station) ?? (onHome ? null : stations.find((s) => s.current) ?? null)
  const dot = (s: RailStation, i: number, on: boolean) => <span className="rl-dot" aria-hidden="true">{s.done && !on ? '✓' : i + 1}</span>
  const text = (name: string, status: string, note?: string) => <span><b>{name}</b><small>{status}{note && <span className="sr-only">. {note}</span>}</small></span>
  const state = (s: RailStation, on: boolean) => (on ? 'now' : s.done ? 'done' : s.current ? 'cur' : 'open')
  return (
    <>
      {/* Every page of every station stays in sight on every page, the start page included: nobody has to guess what lies behind a station. */}
      <nav className="rl" aria-label={labels.stations}>
        <div className={`rl-col rl-home ${HOME_TONE}${onHome ? ' now' : ''}`}>
          <Link className="rl-seg" href={href('board')} aria-current={onHome ? 'page' : undefined}><span className="rl-dot" aria-hidden="true">{FILM}</span>{text(labels.home, labels.homeHint)}</Link>
        </div>
        {stations.map((s, i) => {
          const on = at.station === s.key
          return (
            <div key={s.key} className={`rl-col ${s.tone} ${state(s, on)}`}>
              <Link className="rl-seg" href={href(s.items[0].item)} aria-current={on ? 'true' : undefined}>{dot(s, i, on)}{text(s.name, s.status, s.done ? labels.done : s.current ? labels.here : undefined)}</Link>
              <p className="rl-pages">{s.items.map((x) => <Link key={x.item} href={href(x.item)} aria-current={at.item === x.item ? 'page' : undefined}>{x.label}</Link>)}</p>
              {next && s.current && at.station && next.item !== at.item && <Link className="rl-go" href={href(next.item)}>{next.label} <span aria-hidden="true">→</span></Link>}
            </div>
          )
        })}
      </nav>
      {/* Narrow screens: the 5 stops by name, each one a link, then the stop you are in with the button that opens everything. */}
      <div className={`rm ${onStart ? 'c-brass' : shown?.tone ?? HOME_TONE}`}>
        <nav className="rm-dots" aria-label={labels.stations}>
          <Link className={`${HOME_TONE}${onHome ? ' now' : ' done'}`} href={href('board')} aria-current={onHome ? 'page' : undefined}><i></i>{labels.home}</Link>
          {stations.map((s) => <Link key={s.key} className={`${s.tone} ${state(s, at.station === s.key)}`} href={href(s.items[0].item)} aria-current={at.station === s.key ? 'true' : undefined}><i></i>{s.name}</Link>)}
        </nav>
        {/* Keyed by the path, so the list closes when a link inside it has been followed. */}
        <details key={pathname}>
        <summary>
          <span className="rm-cur">
            <span className="rl-dot" aria-hidden="true">{onStart ? HOUSE : shown ? stations.indexOf(shown) + 1 : FILM}</span>
            {onStart ? text(labels.start, labels.startHint) : shown ? text(shown.name, shown.status) : text(labels.home, labels.homeHint)}
            <em><span className="rm-closed">{labels.menu}</span><span className="rm-opened">{labels.close}</span></em>
          </span>
        </summary>
        <div className="rm-sheet">
          <Link className={`rm-st rm-start${onStart ? ' on' : ''}`} href={`/${lang}`} aria-current={onStart ? 'page' : undefined}><span className="rl-dot" aria-hidden="true">{HOUSE}</span>{text(labels.start, labels.startHint)}</Link>
          <Link className={`rm-st ${HOME_TONE}${onHome ? ' on' : ''}`} href={href('board')} aria-current={onHome ? 'page' : undefined}><span className="rl-dot" aria-hidden="true">{FILM}</span>{text(labels.home, labels.homeHint)}</Link>
          {stations.map((s, i) => {
            const on = at.station === s.key
            return (
              <section key={s.key} className={`${s.tone}${on ? ' on' : ''}`}>
                <div className={`rm-st ${state(s, on)}`}>{dot(s, i, on)}{text(s.name, s.status)}</div>
                <p>{s.items.map((x) => <Link key={x.item} href={href(x.item)} aria-current={at.item === x.item ? 'page' : undefined}>{x.label}</Link>)}</p>
              </section>
            )
          })}
          <div className="rm-foot">{foot}</div>
        </div>
        </details>
      </div>
    </>
  )
}

/** The pages of the station you are in, and the film's next step, on narrow screens. It stays at the top while the page scrolls; wide screens have every page in the rail. The overview has no pages of its own, so it has no such row. */
export function StationTabs({ lang, stations, next }: Pick<Props, 'lang' | 'stations'> & { next: { item: MenuItem; label: string } | null }) {
  const pathname = usePathname()
  const at = locate(pathname, lang)
  const s = stations.find((x) => x.key === at.station)
  // The page you are on comes into sight in the row, also when it is the last of several.
  const row = useRef<HTMLElement>(null)
  useEffect(() => { const nav = row.current, on = nav?.querySelector<HTMLElement>('[aria-current]'); if (nav && on) nav.scrollLeft = on.offsetLeft - nav.offsetLeft - (nav.clientWidth - on.offsetWidth) / 2 }, [pathname])
  if (!s) return null
  return (
    <div className={`rl-tabs ${s.tone}`}>
      <div className="wrap">
        <nav ref={row} aria-label={s.name}>{s.items.map((x) => <Link key={x.item} href={`/${lang}${MENU_PATH[x.item]}`} aria-current={at.item === x.item ? 'page' : undefined}>{x.label}</Link>)}</nav>
        {next && next.item !== at.item && <Link className="rl-next" href={`/${lang}${MENU_PATH[next.item]}`}>{next.label} <span aria-hidden="true">→</span></Link>}
      </div>
    </div>
  )
}

/** The way back to the start page, always in the header: a house with its name, marked while you are there. */
export function StartLink({ lang, label }: { lang: string; label: string }) {
  const on = isStart(usePathname(), lang)
  return <Link className={`sh-start${on ? ' on' : ''}`} href={`/${lang}`} aria-current={on ? 'page' : undefined}>{HOUSE}<span>{label}</span></Link>
}

/** A small menu that opens below its button: the projects behind the film's name, the settings behind the round sign. Without JavaScript it opens and closes by its button alone. */
export function Popover({ className, label, button, children }: { className: string; label: string; button: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  const pathname = usePathname()
  useEffect(() => {
    const close = (e: Event) => { const el = ref.current; if (el?.open && (e instanceof KeyboardEvent ? e.key === 'Escape' : !el.contains(e.target as Node))) el.open = false }
    document.addEventListener('pointerdown', close); document.addEventListener('keydown', close)
    return () => { document.removeEventListener('pointerdown', close); document.removeEventListener('keydown', close) }
  }, [])
  // A page change closes it too.
  useEffect(() => { if (ref.current) ref.current.open = false }, [pathname])
  return (
    <details ref={ref} className={`pop ${className}`}>
      <summary aria-label={label}>{button}</summary>
      <div className="pop-box">{children}</div>
    </details>
  )
}
