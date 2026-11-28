import { NextResponse, type NextRequest } from 'next/server'

// Theme switch that works as a plain link, without JavaScript.
export function GET(request: NextRequest) {
  const to = request.nextUrl.searchParams.get('to') === 'dark' ? 'dark' : 'light'
  const back = request.nextUrl.searchParams.get('back') ?? '/'
  const target = back.startsWith('/') && !back.startsWith('//') ? back : '/'
  const response = NextResponse.redirect(new URL(target, request.url))
  response.cookies.set('theme', to, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax' })
  return response
}
