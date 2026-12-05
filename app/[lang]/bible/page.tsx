import { SubmitButton } from '@/components/SubmitButton'
import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { listRules, listProposals } from '@/lib/rules'
import { loc } from '@/lib/loc'
import { saveRule, addRule, removeRule, accept, reject } from './actions'

export const instant = false

export default async function BiblePage({ searchParams }: PageProps<'/[lang]/bible'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const [rules, proposals] = await Promise.all([listRules(), listProposals()])
  const t = dict.bible
  const f = (await searchParams).f
  const filter = typeof f === 'string' ? f : 'all'
  const cats = [...new Set(rules.map((r) => r.category))]
  const nb = rules.filter((r) => r.severity === 'blocker').length
  const shown = rules.filter((r) => filter === 'all' || r.severity === filter || r.category === filter)
  const base = `/${lang}/bible`
  const tab = (key: string, label: string) => (
    <Link key={key} className={filter === key ? 'on' : undefined} href={key === 'all' ? base : `${base}?f=${encodeURIComponent(key)}`}>{label}</Link>
  )
  const status: Record<string, [string, string]> = { approved: ['frei', t.statusApproved], draft: ['pruefung', t.statusDraft], inactive: ['offen', t.statusInactive] }

  return (
    <section className="screen" id="bible">
      <div className="banner">
        <img className="only-light" src="/banners/b_light_bible.jpg" alt="" />
        <img className="only-dark" src="/banners/b_dark_bible.jpg" alt="" />
      </div>
      <div className="wrap">
        <div className="head"><div><h1>Story Bible</h1><p className="lead">{t.lead}</p></div></div>
        <div className="bible">
          <div>
            <div className="filters">
              {tab('all', t.all.replace('{n}', String(rules.length)))}
              {tab('blocker', `${t.blocker} ${nb}`)}
              {tab('warning', `${t.warning} ${rules.length - nb}`)}
              {cats.map((c) => tab(c, loc(rules.find((r) => r.category === c)?.category_i18n, lang, c)))}
            </div>
            <div className="rules">
              {shown.map((r) => {
                const [chip, label] = status[r.status] ?? ['offen', r.status]
                return (
                  <article className="panel rule" key={r.id}>
                    <header>
                      <div><div className="k">{loc(r.category_i18n, lang, r.category)}</div><h3>{loc(r.name_i18n, lang, r.name)}</h3></div>
                      <span className={`chip sev-${r.severity === 'blocker' ? 'blocker' : 'warnung'}`}>{r.severity === 'blocker' ? t.blocker : t.warning}</span>
                    </header>
                    <dl>
                      <div><dt>{t.inPrompt}</dt><dd>{r.prompt_text}</dd></div>
                      <div><dt>{t.inCheck}</dt><dd>{r.check_text}</dd></div>
                    </dl>
                    <footer><span></span><span className={`chip s-${chip}`}>{label}</span></footer>
                    <details className="help">
                      <summary>{t.edit}</summary>
                      <form action={saveRule.bind(null, r.id)} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                        <div className="field"><label htmlFor={`n-${r.id}`}>{t.fName}</label><input className="input" id={`n-${r.id}`} name="name" defaultValue={loc(r.name_i18n, lang, r.name)} required maxLength={200} /></div>
                        <div className="field"><label htmlFor={`c-${r.id}`}>{t.fCategory}</label><input className="input" id={`c-${r.id}`} name="category" defaultValue={loc(r.category_i18n, lang, r.category)} required maxLength={200} /></div>
                        <div className="field"><label htmlFor={`s-${r.id}`}>{t.fSeverity}</label><select className="input" id={`s-${r.id}`} name="severity" defaultValue={r.severity}><option value="blocker">{t.blocker}</option><option value="warning">{t.warning}</option></select></div>
                        <div className="field"><label htmlFor={`st-${r.id}`}>{t.fStatus}</label><select className="input" id={`st-${r.id}`} name="status" defaultValue={r.status}><option value="approved">{t.statusApproved}</option><option value="draft">{t.statusDraft}</option><option value="inactive">{t.statusInactive}</option></select></div>
                        <div className="field"><label htmlFor={`p-${r.id}`}>{t.inPrompt}</label><textarea className="input" id={`p-${r.id}`} name="prompt_text" defaultValue={r.prompt_text} required maxLength={20000}></textarea></div>
                        <div className="field"><label htmlFor={`k-${r.id}`}>{t.inCheck}</label><textarea className="input" id={`k-${r.id}`} name="check_text" defaultValue={r.check_text} required maxLength={20000}></textarea></div>
                        <SubmitButton className="btn primary" style={{ justifySelf: 'start' }}>{t.save}</SubmitButton>
                      </form>
                      <form action={removeRule.bind(null, r.id)} style={{ marginTop: 12 }}><SubmitButton className="btn ghost" style={{ color: 'var(--coral)' }}>{t.delete}</SubmitButton></form>
                    </details>
                  </article>
                )
              })}
            </div>
          </div>
          <aside className="side">
            {proposals.length === 0
              ? <div className="panel prop"><h3>{t.sideTitle}</h3><p className="note">{t.sideEmpty}</p></div>
              : <div className="panel prop"><h3>{t.proposals.replace('{n}', String(proposals.length))}</h3></div>}
            {proposals.map((p) => (
              <div className="panel prop" key={p.id}>
                <p className="q">{loc(p.name_i18n, lang, p.name)}</p>
                <p className="why">{p.prompt_text}</p>
                {p.source_stage && <p className="why">{t.fromStage.replace('{n}', String(p.source_stage))}</p>}
                <div className="row">
                  <form action={accept.bind(null, p.id)}><SubmitButton className="btn primary">{t.accept}</SubmitButton></form>
                  <form action={reject.bind(null, p.id)}><SubmitButton className="btn ghost">{t.reject}</SubmitButton></form>
                </div>
              </div>
            ))}
            <details className="panel prop">
              <summary style={{ fontWeight: 650, cursor: 'pointer' }}>{t.newRule}</summary>
              <form action={addRule} style={{ display: 'grid', gap: 12, marginTop: 12 }}>
                <div className="field"><label htmlFor="new-name">{t.fName}</label><input className="input" id="new-name" name="name" required maxLength={200} /></div>
                <div className="field"><label htmlFor="new-cat">{t.fCategory}</label><input className="input" id="new-cat" name="category" required maxLength={200} /></div>
                <div className="field"><label htmlFor="new-sev">{t.fSeverity}</label><select className="input" id="new-sev" name="severity" defaultValue="blocker"><option value="blocker">{t.blocker}</option><option value="warning">{t.warning}</option></select></div>
                <div className="field"><label htmlFor="new-p">{t.inPrompt}</label><textarea className="input" id="new-p" name="prompt_text" required maxLength={20000}></textarea></div>
                <div className="field"><label htmlFor="new-c">{t.inCheck}</label><textarea className="input" id="new-c" name="check_text" required maxLength={20000}></textarea></div>
                <SubmitButton className="btn primary">{t.create}</SubmitButton>
                <p className="note">{t.editSoon}</p>
              </form>
            </details>
            <p className="note">{t.recheck}</p>
          </aside>
        </div>
      </div>
    </section>
  )
}
