import { SubmitButton } from '@/components/SubmitButton'
import type { Metadata } from 'next'
import type { CSSProperties } from 'react'
import localFont from 'next/font/local'
import { cookies } from 'next/headers'
import Link from 'next/link'
import { MainMenu, MenuTrail } from '@/components/MainMenu'
import { MENU } from '@/lib/menu'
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

  const labels = { items: Object.fromEntries(MENU.flatMap((g) => g.items.map((i) => [i, dict.nav[i]]))) as Record<(typeof MENU)[number]['items'][number], string>, groups: dict.nav.groups, menu: dict.shell.menu, screens: dict.shell.screens }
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
        <header className={signedIn ? 'top nv' : 'top'}>
          <div className="wrap">
            <Link className="mark" href={`/${lang}`}><i></i>Director&apos;s OS</Link>
            {/* Signed in, narrow screens get language, theme and account inside the menu sheet; wide screens keep them in the bar. */}
            {signedIn && <MainMenu lang={lang} labels={labels}>{tools}</MainMenu>}
            <div className="nv-tools">{tools}</div>
          </div>
          {signedIn && <MenuTrail lang={lang} labels={labels} />}
        </header>
        <main>{children}</main>
        <footer className="end"><div className="wrap">{dict.shell.footer}</div></footer>
      </body>
    </html>
  )
}
