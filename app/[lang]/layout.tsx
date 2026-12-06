import { BrandMark } from '@/components/BrandMark'
import { SubmitButton } from '@/components/SubmitButton'
import type { Metadata, Viewport } from 'next'
import type { CSSProperties } from 'react'
import localFont from 'next/font/local'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { FilmRail, Popover, StartLink, StationTabs, type RailStation } from '@/components/FilmRail'
import { OrderDock } from '@/components/OrderDock'
import { STATIONS, initialsOf, labelText } from '@/lib/menu'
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

// On a phone's home screen the platform opens like an app: under its own name, without the browser around it.
export const metadata: Metadata = { title: "Director's OS", applicationName: "Director's OS", appleWebApp: { capable: true, title: "Director's OS" } }

const SHELL = { light: '#EDEFEC', dark: '#0B1112' }
/** The bar of the phone takes the colour of the page: the chosen theme, or light and dark as the device says. */
export async function generateViewport(): Promise<Viewport> {
  const theme = (await cookies()).get('theme')?.value
  if (theme === 'light' || theme === 'dark') return { themeColor: SHELL[theme] }
  return { themeColor: [{ media: '(prefers-color-scheme: light)', color: SHELL.light }, { media: '(prefers-color-scheme: dark)', color: SHELL.dark }] }
}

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
  const railLabels = { home: dict.nav.home, homeHint: dict.nav.homeHint, start: dict.start.here, startHint: dict.start.allFilms, stations: r.stations, menu: r.menu, close: r.close, done: r.done, here: r.here }
  const email = typeof auth?.claims?.email === 'string' ? auth.claims.email : ''
  const meta = auth?.claims?.user_metadata as { name?: unknown } | undefined
  const initials = initialsOf(typeof meta?.name === 'string' ? meta.name : '', email)
  async function open(id: string) { 'use server'; await selectProject(id); redirect(`/${lang}/film`) }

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
      {/* On a phone the guide sits in the list of stations; the start page has no such list, so it is here as well. */}
      {signedIn && <Link className="theme sh-guide" href={`/${lang}/guide`}>{dict.nav.guide}</Link>}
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
                <Link className="mark" href={`/${lang}`}><BrandMark id="bm-sh" />Director&apos;s OS</Link>
                <StartLink lang={lang} label={dict.start.here} />
                {/* Without an open film (none yet, or its numbers could not be read) the way to the projects stays. */}
                {!film && <Link className="sh-proj sh-noproj" href={`/${lang}#films`}>{r.allProjects}</Link>}
                {film && (
                  <Popover className="sh-proj" label={r.allProjects} button={<><span><b>{film.title}</b><small>{film.shots > 0 ? r.meta.replace('{n}', String(film.shots)).replace('{s}', formatSeconds(film.seconds, lang)) : r.noShots}</small></span><em aria-hidden="true">▾</em></>}>
                    {film.others.length > 0 && <small>{r.switchTo}</small>}
                    {film.others.map((p) => <form key={p.id} action={open.bind(null, p.id)}><button type="submit">{p.title}</button></form>)}
                    <Link href={`/${lang}#films`}>{r.allProjects}</Link>
                  </Popover>
                )}
                <span className="sh-sp"></span>
                {/* 1 way in for every job: videos in, a wish, and the director in the cloud works it off. */}
                {film && <OrderDock lang={lang} projectId={film.id} t={dict.order} styleNames={dict.series.styleNames} />}
                <Link className="sh-q" href={`/${lang}/guide`}><span aria-hidden="true">?</span> {dict.nav.guide}</Link>
                <Popover className="sh-me" label={r.settings} button={<><span>{lang.toUpperCase()}</span><i>{initials || '·'}</i></>}>{tools}</Popover>
              </div>
              <div className="wrap">
                {/* Narrow screens get the projects, the guide and the settings inside the list of stations. */}
                <FilmRail lang={lang} stations={stations} labels={railLabels} next={next} foot={<><Link className="theme" href={`/${lang}/guide`}>{dict.nav.guide}</Link>{tools}</>} />
              </div>
            </header>
            <StationTabs lang={lang} stations={stations} next={next} />
          </>
        ) : (
          <header className="top">
            <div className="wrap">
              <Link className="mark" href={`/${lang}`}><BrandMark id="bm-top" />Director&apos;s OS</Link>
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
