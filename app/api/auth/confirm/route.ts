import { type EmailOtpType } from '@supabase/supabase-js'
import { NextResponse, type NextRequest } from 'next/server'
import { createClient } from '@/lib/supabase/server'

// Token exchange for mail links. Handles both forms Supabase can send: a PKCE code and a token hash.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl
  const token_hash = searchParams.get('token_hash')
  const type = searchParams.get('type') as EmailOtpType | null
  const next = searchParams.get('next') ?? '/de/account'
  const target = /^\/(de|en|es)(\/|$)/.test(next) ? next : '/de/account'
  const lang = target.split('/')[1]
  // Default Supabase mail template: the link comes back with a PKCE code.
  const code = searchParams.get('code')
  if (code) {
    const supabase = await createClient()
    const { error } = await supabase.auth.exchangeCodeForSession(code)
    if (!error) return NextResponse.redirect(new URL(target, request.url))
  }
  // Token-hash template from the official server-side guide.
  if (token_hash && type) {
    const supabase = await createClient()
    const { error } = await supabase.auth.verifyOtp({ type, token_hash })
    if (!error) return NextResponse.redirect(new URL(target, request.url))
  }
  return NextResponse.redirect(new URL(`/${lang}/reset?state=link`, request.url))
}
