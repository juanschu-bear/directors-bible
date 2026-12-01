'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

/** The main menu. The page you are on is always marked, on the server render too, so it shows without JavaScript. */
export function NavLinks({ lang, items }: { lang: string; items: { path: string; label: string }[] }) {
  const here = (usePathname() ?? '').replace(/\/+$/, '')
  const base = `/${lang}`
  return items.map(({ path, label }) => {
    const href = base + path
    // The board is the start page; every other entry also covers its sub-pages.
    const active = path === '' ? here === base || here === '' : here === href || here.startsWith(href + '/')
    return <Link key={path} href={href} aria-current={active ? 'page' : undefined}>{label}</Link>
  })
}
