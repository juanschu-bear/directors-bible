import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getDictionary, getLocale } from '../dictionaries'
import { createClient } from '@/lib/supabase/server'
import { login } from './actions'

export const instant = false

export default async function LoginPage({ searchParams }: PageProps<'/[lang]/login'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.login
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (data?.claims?.sub) redirect(`/${lang}`)
  const { error } = await searchParams
  return (
    <section className="screen" id="login">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_board.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_board.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="panel login">
          <div><h2>{t.title}</h2><p className="note">{t.description}</p></div>
          {error && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.error}</p>}
          <form action={login.bind(null, lang)} style={{ display: 'grid', gap: 16 }}>
            <div className="field"><label htmlFor="email">{t.email}</label><input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={320} /></div>
            <div className="field"><label htmlFor="password">{t.password}</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" required maxLength={1024} /></div>
            <SubmitButton className="btn primary">{t.submit}</SubmitButton>
          </form>
          <Link href={`/${lang}/reset`} className="note">{dict.account.forgot}</Link>
        </div>
      </div>
    </section>
  )
}
