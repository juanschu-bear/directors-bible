import { SubmitButton } from '@/components/SubmitButton'
import type { Metadata } from 'next'
import type { CSSProperties } from 'react'
import localFont from 'next/font/local'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { FilmRail, Popover, StationTabs, type RailStation } from '@/components/FilmRail'
import { STATIONS, labelText } from '@/lib/menu'
import { filmStanding } from '@/lib/film'
import { formatSeconds } from '@/lib/shots'
import { selectProject } from '@/lib/project-actions'
import { redirect } from 'next/navigation'
import { getDictionary, getLocale, locales } from './dictionaries'
import { createClient } from '@/lib/supabase/server'
import { logout } from './login/actions'
import '../globals.css'

const display = localFont({ src: '../fonts/bricolage.woff2', variable: '--font-display', weight: '200 800', display: 'swap' })
const body = localFont({ src: '../fonts/instrument-sans.woff2', variable: '--font-body', weight: '400 700', display: 'swap' })

// The theme cookie is read per request, and every page sits behind a login,
// so this segment is allowed to block instead of being prerendered.
export const instant = false

export const metadata: Metadata = { title: "Director's OS" }

export async function generateStaticParams() {
  return locales.map((lang) => ({ lang }))
}

export default async function RootLayout({ children }: LayoutProps<'/[lang]'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const theme = (await cookies()).get('theme')?.value
  const { data: auth } = await (await createClient()).auth.getClaims()
  const signedIn = Boolean(auth?.claims?.sub)
  const fixed = theme === 'dark' || theme === 'light' ? theme : undefined

  const film = signedIn ? await filmStanding().catch(() => null) : null
  const r = dict.rail
  const stations: RailStation[] = STATIONS.map((s) => ({
    key: s.key, tone: s.tone, name: dict.nav.groups[s.key], items: s.items.map((item) => ({ item, label: dict.nav[item] })),
    status: film ? labelText(film.stations[s.key].label, r) : '', done: film?.stations[s.key].state === 'done', current: film?.current === s.key,
  }))
  const next = film?.next ? { item: film.next.item, label: r.next.replace('{x}', r[film.next.id]) } : null
  const railLabels = { home: dict.nav.home, homeHint: dict.nav.homeHint, stations: r.stations, allStations: r.allStations, close: r.close, done: r.done, here: r.here }
  const email = typeof auth?.claims?.email === 'string' ? auth.claims.email : ''
  const parts = email.split('@')[0].split(/[^a-zA-Z]+/).filter(Boolean)
  const initials = ((parts.length > 1 ? parts[0][0] + parts[1][0] : parts[0]?.slice(0, 2)) ?? '').toUpperCase()
  async function open(id: string) { 'use server'; await selectProject(id); redirect(`/${lang}`) }

  const tools = (
    <>
      <span className="lang" role="group" aria-label={dict.shell.language}>
        {locales.map((l) => (
          <Link key={l} href={`/${l}`} hrefLang={l} aria-current={l === lang ? 'true' : undefined}>{l.toUpperCase()}</Link>
        ))}
      </span>
      {/* Plain links so the switch works without JavaScript. With no cookie the system setting decides. */}
      <a className="theme only-light" href={`/theme?to=dark&back=/${lang}`}>{dict.shell.toDark}</a>
      <a className="theme only-dark" href={`/theme?to=light&back=/${lang}`}>{dict.shell.toLight}</a>
      {signedIn && <Link className="theme" href={`/${lang}/account`}>{dict.account.title}</Link>}
      {signedIn && <form action={logout.bind(null, lang)}><SubmitButton className="theme" style={{ background: 'none', cursor: 'pointer', font: 'inherit', fontSize: '.9rem', fontWeight: 550 }}>{dict.login.logout}</SubmitButton></form>}
    </>
  )

  return (
    <html lang={lang} data-theme={fixed} className={`${display.variable} ${body.variable}`} style={{ '--selected-label': JSON.stringify(dict.selected) } as CSSProperties}>
      <body>
        {signedIn ? (
          <>
            <header className="sh">
              <div className="wrap sh-top">
                <Link className="mark" href={`/${lang}`}><i></i>Director&apos;s OS</Link>
                {/* Without an open film (none yet, or its numbers could not be read) the way to the projects stays. */}
                {!film && <Link className="sh-proj sh-noproj" href={`/${lang}/projects`}>{r.allProjects}</Link>}
                {film && (
                  <Popover className="sh-proj" label={r.allProjects} button={<><span><b>{film.title}</b><small>{film.shots > 0 ? r.meta.replace('{n}', String(film.shots)).replace('{s}', formatSeconds(film.seconds, lang)) : r.noShots}</small></span><em aria-hidden="true">▾</em></>}>
                    {film.others.length > 0 && <small>{r.switchTo}</small>}
                    {film.others.map((p) => <form key={p.id} action={open.bind(null, p.id)}><button type="submit">{p.title}</button></form>)}
                    <Link href={`/${lang}/projects`}>{r.allProjects}</Link>
                  </Popover>
                )}
                <span className="sh-sp"></span>
                <Link className="sh-q" href={`/${lang}/guide`}><span aria-hidden="true">?</span> {dict.nav.guide}</Link>
                <Popover className="sh-me" label={r.settings} button={<><span>{lang.toUpperCase()}</span><i>{initials || '·'}</i></>}>{tools}</Popover>
              </div>
              <div className="wrap">
                {/* Narrow screens get the projects, the guide and the settings inside the list of stations. */}
                <FilmRail lang={lang} stations={stations} labels={railLabels} foot={<><Link className="theme" href={`/${lang}/projects`}>{r.allProjects}</Link><Link className="theme" href={`/${lang}/guide`}>{dict.nav.guide}</Link>{tools}</>} />
              </div>
            </header>
            <StationTabs lang={lang} stations={stations} next={next} />
          </>
        ) : (
          <header className="top">
            <div className="wrap">
              <Link className="mark" href={`/${lang}`}><i></i>Director&apos;s OS</Link>
              <div className="top-tools">{tools}</div>
            </div>
          </header>
        )}
        <main>{children}</main>
        <footer className="end"><div className="wrap">{dict.shell.footer}</div></footer>
      </body>
    </html>
  )
}
