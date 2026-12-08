import { SubmitButton } from '@/components/SubmitButton'
import { redirect } from 'next/navigation'
import { getDictionary, getLocale } from '../dictionaries'
import { createClient } from '@/lib/supabase/server'
import { changePassword, pickProject, addProject, saveName } from './actions'
import { listProjects, getProjectId } from '@/lib/projects'

export const instant = false

export default async function AccountPage({ searchParams }: PageProps<'/[lang]/account'>) {
  const lang = await getLocale()
  const t = (await getDictionary()).account
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  if (!data?.claims?.sub) redirect(`/${lang}/login`)
  const { state } = await searchParams
  const [projects, activeId] = await Promise.all([listProjects(), getProjectId().catch(() => null)])
  const email = typeof data.claims.email === 'string' ? data.claims.email : ''
  const meta = data.claims.user_metadata as { name?: unknown } | undefined
  const name = typeof meta?.name === 'string' ? meta.name : ''

  return (
    <section className="screen" id="account">
      <div className="wrap" style={{ paddingTop: 48 }}>
        <div className="panel login">
          <div><h2>{t.title}</h2>{email && <p className="note">{t.signedInAs.replace('{x}', email)}</p>}</div>
          {state === 'named' && <p role="status" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t.nameSaved}</p>}
          <form action={saveName.bind(null, lang)} style={{ display: 'grid', gap: 16 }}>
            <div className="field"><label htmlFor="name">{t.name}</label><input className="input" id="name" name="name" type="text" autoComplete="name" defaultValue={name} maxLength={80} /><span className="note">{t.nameHint}</span></div>
            <SubmitButton className="btn ghost">{t.nameSave}</SubmitButton>
          </form>
          {state === 'saved' && <p role="status" style={{ color: 'var(--teal)', fontWeight: 600 }}>{t.saved}</p>}
          {state === 'mismatch' && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.mismatch}</p>}
          {state === 'invalid' && <p role="alert" style={{ color: 'var(--coral)', fontWeight: 600 }}>{t.invalid}</p>}
          <form action={changePassword.bind(null, lang)} style={{ display: 'grid', gap: 16 }}>
            <div className="field"><label htmlFor="password">{t.newPw}</label><input className="input" id="password" name="password" type="password" autoComplete="new-password" required minLength={10} maxLength={72} /><span className="note">{t.rule}</span></div>
            <div className="field"><label htmlFor="repeat">{t.repeat}</label><input className="input" id="repeat" name="repeat" type="password" autoComplete="new-password" required minLength={10} maxLength={72} /></div>
            <SubmitButton className="btn primary">{t.save}</SubmitButton>
          </form>
        </div>
        <div className="panel login" style={{ marginTop: 24 }}>
          <h2>{t.projects}</h2>
          {projects.map((p) => (
            <div key={p.id} style={{ display: 'flex', gap: 12, alignItems: 'center', justifyContent: 'space-between' }}>
              <b>{p.title}</b>
              {p.id === activeId ? <span className="chip s-frei">{t.active}</span> : <form action={pickProject.bind(null, p.id)}><SubmitButton className="btn ghost">{t.select}</SubmitButton></form>}
            </div>
          ))}
          <form action={addProject} style={{ display: 'grid', gap: 12 }}>
            <div className="field"><label htmlFor="title">{t.newProject}</label><input className="input" id="title" name="title" required maxLength={200} placeholder={t.pTitle} /></div>
            <SubmitButton className="btn ghost" style={{ justifySelf: 'start' }}>{t.pCreate}</SubmitButton>
          </form>
        </div>
      </div>
    </section>
  )
}
