'use server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { z } from 'zod'
export async function login(locale: string, form: FormData) {
  const lang = z.enum(['de','en','es']).parse(locale)
  const email = String(form.get('email') ?? '').trim()
  const password = String(form.get('password') ?? '')
  if (!email || !password || email.length > 320 || password.length > 1024) redirect(`/${lang}/login?error=credentials`)
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) redirect(`/${lang}/login?error=credentials`)
  redirect(`/${lang}`)
}
export async function logout(locale: string) {
  const lang = z.enum(['de','en','es']).parse(locale)
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut()
  if (error) throw error
  redirect(`/${lang}/login`)
}
