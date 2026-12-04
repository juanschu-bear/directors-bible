'use server'

import { redirect } from 'next/navigation'
import { headers } from 'next/headers'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'

const locale = z.enum(['de', 'en', 'es'])

// Signed-in password change, as in the official Supabase password guide: updateUser({ password }).
export async function changePassword(lang: string, form: FormData) {
  const l = locale.parse(lang)
  const password = String(form.get('password') ?? '')
  const repeat = String(form.get('repeat') ?? '')
  if (password !== repeat) redirect(`/${l}/account?state=mismatch`)
  if (password.length < 10 || password.length > 72) redirect(`/${l}/account?state=invalid`)
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) redirect(`/${l}/login`)
  const { error } = await supabase.auth.updateUser({ password })
  redirect(`/${l}/account?state=${error ? 'invalid' : 'saved'}`)
}

// The name lives in the user's own metadata, as in the official Supabase guide: updateUser({ data }). The session is renewed so the new name is in the token at once.
export async function saveName(lang: string, form: FormData) {
  const l = locale.parse(lang)
  const name = String(form.get('name') ?? '').trim().slice(0, 80)
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) redirect(`/${l}/login`)
  const { error } = await supabase.auth.updateUser({ data: { name } })
  if (!error) await supabase.auth.refreshSession()
  redirect(`/${l}/account?state=${error ? 'invalid' : 'named'}`)
}

// Forgot password: the reset mail links to /api/auth/confirm, which signs the user in and sends them to the account page.
export async function requestReset(lang: string, form: FormData) {
  const l = locale.parse(lang)
  const email = String(form.get('email') ?? '').trim()
  if (email && email.length <= 320) {
    const h = await headers()
    const origin = `${h.get('x-forwarded-proto') ?? 'https'}://${h.get('x-forwarded-host') ?? h.get('host')}`
    const supabase = await createClient()
    // The mail link returns to the confirm route, which creates the session and then opens the account page.
    await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${origin}/api/auth/confirm?next=/${l}/account` })
  }
  // Same answer whether or not the account exists.
  redirect(`/${l}/reset?state=sent`)
}

export async function pickProject(id: string) {
  const { selectProject } = await import('@/lib/project-actions')
  await selectProject(id)
}

export async function addProject(form: FormData) {
  const title = String(form.get('title') ?? '').trim()
  if (!title) return
  const { createProject } = await import('@/lib/project-actions')
  await createProject({ title })
}
