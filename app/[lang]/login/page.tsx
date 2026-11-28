import { redirect } from 'next/navigation'
import { getLocale } from '../dictionaries'
import { createClient } from '@/lib/supabase/server'
import { backendDictionary } from '@/lib/i18n'
import { login } from './actions'
export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const lang = await getLocale()
  const t = backendDictionary(lang).login
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (data?.claims?.sub) redirect(`/${lang}`)
  const { error } = await searchParams
  return <section>
    <h1>{t.title}</h1>
    <p>{t.description}</p>
    {error && <p role="alert">{t.error}</p>}
    <form action={login.bind(null, lang)}>
      <p><label htmlFor="email">{t.email}</label><input id="email" name="email" type="email" autoComplete="username" required maxLength={320} /></p>
      <p><label htmlFor="password">{t.password}</label><input id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024} /></p>
      <button type="submit">{t.submit}</button>
    </form>
  </section>
}
