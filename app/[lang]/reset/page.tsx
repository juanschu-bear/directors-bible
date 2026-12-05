import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { requestReset } from '../account/actions'

export const instant = false

export default async function ResetPage({ searchParams }: PageProps<'/[lang]/reset'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.account
  const { state } = await searchParams

  return (
    <section className="screen" id="reset">
      <div className="wrap" style={{ paddingTop: 48 }}>
        <div className="panel login">
          <div><h2>{t.resetTitle}</h2><p className="note">{t.resetLead}</p></div>
          {state === 'sent' && <p role="status" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t.sent}</p>}
          {state === 'link' && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.linkError}</p>}
          <form action={requestReset.bind(null, lang)} style={{ display: 'grid', gap: 16 }}>
            <div className="field"><label htmlFor="email">{dict.login.email}</label><input className="input" id="email" name="email" type="email" autoComplete="username" required maxLength={320} /></div>
            <SubmitButton className="btn primary">{t.send}</SubmitButton>
          </form>
          <Link href={`/${lang}/login`} className="note">{t.backLogin}</Link>
        </div>
      </div>
    </section>
  )
}
