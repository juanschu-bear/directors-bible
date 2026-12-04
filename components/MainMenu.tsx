'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import type { ReactNode } from 'react'
import { MENU, MENU_PATH, locate, type MenuGroup, type MenuItem } from '@/lib/menu'

type Labels = { items: Record<MenuItem, string>; groups: Record<MenuGroup, string>; menu: string; screens: string }

/**
 * The main menu. 16 entries in 5 numbered groups, in the order of the work.
 * Wide screens show the groups in one row and open a group on hover or focus.
 * Narrow screens show one button that opens everything. Both work without JavaScript,
 * and the page you are on is marked on the server render too.
 */
export function MainMenu({ lang, labels, children }: { lang: string; labels: Labels; children?: ReactNode }) {
  const pathname = usePathname()
  const at = locate(pathname, lang)
  const href = (item: MenuItem) => `/${lang}${MENU_PATH[item]}`
  const link = (item: MenuItem) => <Link key={item} href={href(item)} aria-current={at.item === item ? 'page' : undefined}>{labels.items[item]}</Link>
  return (
    <>
      <nav className="nv-bar" aria-label={labels.screens}>
        {MENU.map((g, i) => (
          <div key={g.key} className={at.group === g.key ? 'nv-grp here' : 'nv-grp'}>
            <Link className="nv-tab" href={href(g.items[0])}><small>{i + 1}</small>{labels.groups[g.key]}</Link>
            <div className="nv-drop">{g.items.map(link)}</div>
          </div>
        ))}
      </nav>
      {/* Keyed by the path, so the sheet closes when a link inside it has been followed. */}
      <details className="nv-m" key={pathname}>
        <summary><b>{labels.menu}</b><i></i></summary>
        <div className="nv-sheet">
          {MENU.map((g, i) => (
            <section key={g.key} className={g.tone}>
              <h4><small>{i + 1}</small>{labels.groups[g.key]}</h4>
              {g.items.map(link)}
            </section>
          ))}
          <div className="nv-foot">{children}</div>
        </div>
      </details>
    </>
  )
}

/** The slim row below the header: the group you are in, as a coloured sign with its number, and the pages of that group. */
export function MenuTrail({ lang, labels }: { lang: string; labels: Labels }) {
  const at = locate(usePathname(), lang)
  if (at.index === undefined) return null
  const g = MENU[at.index]
  return (
    <div className={`nv-sub ${g.tone}`}>
      <div className="wrap">
        <span className="nv-here"><small>{at.index + 1}</small>{labels.groups[g.key]}</span>
        {g.items.map((item) => <Link key={item} href={`/${lang}${MENU_PATH[item]}`} aria-current={at.item === item ? 'page' : undefined}>{labels.items[item]}</Link>)}
      </div>
    </div>
  )
}
