import { NextResponse, type NextRequest } from 'next/server'
import { match } from '@formatjs/intl-localematcher'
import Negotiator from 'negotiator'
import { refreshSession } from './lib/supabase/proxy'

const locales = ['de', 'en', 'es']
const defaultLocale = 'de'

function getLocale(request: NextRequest) {
  const headers = { 'accept-language': request.headers.get('accept-language') ?? '' }
  const languages = new Negotiator({ headers }).languages()
  try {
    return match(languages, locales, defaultLocale)
  } catch {
    return defaultLocale
  }
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const { response, claims } = await refreshSession(request)
  const locale = locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`))
  let redirectUrl: URL | undefined
  if (!pathname.startsWith('/api/')) {
    if (!locale) {
      redirectUrl = request.nextUrl.clone()
      redirectUrl.pathname = `/${getLocale(request)}${pathname}`
    } else if (!claims && pathname !== `/${locale}/login` && pathname !== `/${locale}/reset`) {
      redirectUrl = new URL(`/${locale}/login`, request.url)
    }
  }
  if (redirectUrl) {
    const redirect = NextResponse.redirect(redirectUrl)
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie))
    redirect.headers.set('Cache-Control', 'private, no-store')
    return redirect
  }
  return response
}

export const config = {
  // Skip Next.js internals, the theme switch, static files (the caption style pictures under series/ too) and what a phone fetches to install the platform (manifest and signs)
  matcher: ['/((?!\\.well-known/workflow|_next|theme|banners|img|series/|favicon.ico|manifest.webmanifest|icons/|icon.png|apple-icon.png).*)'],
}
