import { redirect } from 'next/navigation'
import { getDictionary, getLocale } from '../dictionaries'
import { createClient } from '@/lib/supabase/server'
import { changePassword } from './actions'

export const instant = false

export default async function AccountPage({ searchParams }: PageProps<'/[lang]/account'>) {
  const lang = await getLocale()
  const t = (await getDictionary()).account
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) redirect(`/${lang}/login`)
  const { state } = await searchParams
  const email = typeof data.claims.email === 'string' ? data.claims.email : ''

  return (
    <section className="screen" id="account">
      <div className="wrap" style={{ paddingTop: 48 }}>
        <div className="panel login">
          <div><h2>{t.title}</h2>{email && <p className="note">{t.signedInAs.replace('{x}', email)}</p>}</div>
          {state === 'saved' && <p role="status" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t.saved}</p>}
          {state === 'mismatch' && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.mismatch}</p>}
          {state === 'invalid' && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.invalid}</p>}
          <form action={changePassword.bind(null, lang)} style={{ display: 'grid', gap: 16 }}>
            <div className="field"><label htmlFor="password">{t.newPw}</label><input className="input" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} /><span className="note">{t.rule}</span></div>
            <div className="field"><label htmlFor="repeat">{t.repeat}</label><input className="input" id="repeat" name="repeat" type="password" autoComplete="new-password" required minLength={10} maxLength={72} /></div>
            <button className="btn primary" type="submit">{t.save}</button>
          </form>
        </div>
      </div>
    </section>
  )
}
