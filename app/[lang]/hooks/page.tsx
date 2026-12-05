import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { borrowedHooks, listHooks, voiceRules } from '@/lib/hooks'
import { HOOK_FORMS, HOOK_ORIGINS, HOOK_SORTS, filterHref, formReach, groupHooks, readFilter, themesOf, type Hook } from '@/lib/hooks-shared'
import { SubmitButton } from '@/components/SubmitButton'
import { develop } from '../inspiration/actions'
import { addHookAction, openBorrowedAction, removeHookAction } from './actions'

const TONE = ['c-brass', 'c-teal', 'c-coral', 'c-slate']
const ORIGIN_TONE = { voice: 'c-teal', script: 'c-slate', talk: 'c-brass', own: 'c-coral' } as const
const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((acc, [k, x]) => acc.replace(`{${k}}`, String(x)), s)

export default async function HooksPage({ searchParams }: PageProps<'/[lang]/hooks'>) {
  const dict = await getDictionary(), lang = await getLocale(), query = await searchParams
  const t = dict.hooks
  // Until the migration has run, the page says so instead of failing.
  const data = await Promise.all([listHooks(), borrowedHooks(), voiceRules()]).catch(() => null)
  if (!data) return <section className="screen" id="hooks"><div className="wrap"><div className="head in-hero" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const [hooks, borrowed, voice] = data
  const f = readFilter(query), base = `/${lang}/hooks`
  const num = new Intl.NumberFormat(lang)
  const themes = themesOf(hooks), reach = formReach(hooks), groups = f.origin === 'borrowed' ? [] : groupHooks(hooks, f)
  const spoken = hooks.filter((h) => h.origin === 'voice' || h.origin === 'talk').length
  const best = reach[0], last = reach.length > 1 ? reach[reach.length - 1] : null
  const state = typeof query.state === 'string' ? query.state : ''
  const origins = HOOK_ORIGINS.filter((o) => hooks.some((h) => h.origin === o))

  const item = (h: Hook) => (
    <li key={h.id} className="hk-item">
      {h.thumb ? <img src={h.thumb} alt="" /> : <i className="hk-nothumb" aria-hidden="true"></i>}
      <div className="hk-body">
        <q lang={h.language}>{h.line}</q>
        <div className="hk-meta">
          {h.views !== null && <strong>{num.format(h.views)}<small>{t.viewsWord}</small></strong>}
          <span className={`hk-art tint ${ORIGIN_TONE[h.origin]}`}>{t.origins[h.origin]}</span>
          {h.form && <span className="hk-form">{t.forms[h.form]}</span>}
          {h.wordsPerMinute !== null && h.seconds !== null && <small>{fill(t.pace, { w: h.wordsPerMinute, s: h.seconds })}</small>}
        </div>
        <div className="hk-act">
          {/* Developing a hook opens a project of its own, so its writing never lands in the film that happens to be open. */}
          <form action={develop.bind(null, `h.${h.id}`, lang)}><SubmitButton className="btn ghost">{t.write}</SubmitButton></form>
          {h.url && <a className="gl-link" href={h.url} target="_blank" rel="noreferrer">{t.watch}</a>}
          {h.origin === 'own' && <form action={removeHookAction}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="lang" value={lang} /><SubmitButton className="gl-link">{t.remove}</SubmitButton></form>}
        </div>
      </div>
    </li>
  )

  return (
    <section className="screen" id="hooks">
      <div className="wrap">
        <div className="head in-hero" style={{ marginTop: 40 }}>
          <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
          <div className="panel next in-rule"><h3>{t.ruleTitle}</h3><p>{t.rule}</p></div>
        </div>

        {hooks.length > 0 && (
          <div className="hk-tiles">
            <div className="gl-tile tint c-brass"><strong>{num.format(hooks.length)}</strong><span>{hooks.length === 1 ? t.tileTotal1 : t.tileTotal}</span></div>
            <div className="gl-tile tint c-teal"><strong>{num.format(spoken)}</strong><span>{t.tileVoice}</span></div>
            {best && <div className="gl-tile tint c-coral"><strong>{num.format(best.mid)}</strong><span>{fill(t.tileBest, { with: t.openWith[best.form] })}</span></div>}
            <div className="gl-tile tint c-slate"><strong>{num.format(themes.length)}</strong><span>{themes.length === 1 ? t.tileThemes1 : t.tileThemes}</span></div>
          </div>
        )}

        {(voice || reach.length > 0) && (<>
          <div className="sectitle tint c-teal"><h2>{t.voiceTitle}</h2>{voice?.intro && <p>{voice.intro}</p>}</div>
          <div className="hk-two">
            <div className="panel tint c-teal">
              <h3>{t.printTitle}</h3>
              {voice ? (<>
                <p className="sub">{t.printSub}</p>
                <ul className="hk-print">
                  {voice.traits.map((x) => <li key={x.name} className={x.avoid ? 'warn' : undefined}><b>{x.name}</b><em>{x.value}</em>{x.note && <small>{x.note}</small>}</li>)}
                </ul>
                <div className="hk-act" style={{ marginTop: 18 }}><Link className="btn ghost" href={`/${lang}/knowledge`}>{t.printEdit}</Link></div>
              </>) : (<>
                <p className="sub"><b>{t.printNoneTitle}.</b> {t.printNone}</p>
                <div className="hk-act"><Link className="btn ghost" href={`/${lang}/knowledge`}>{t.toKnowledge}</Link></div>
              </>)}
            </div>
            <div className="panel tint c-brass">
              <h3>{t.formTitle}</h3>
              {reach.length === 0 ? <p className="sub">{t.formNone}</p> : (<>
                <p className="sub">{t.formSub}</p>
                {reach.map((r) => <div key={r.form} className="hk-bar"><span>{t.forms[r.form]}</span><div><i style={{ width: `${Math.max(3, Math.round((r.mid / reach[0].mid) * 100))}%` }}></i></div><b>{num.format(r.mid)}</b><small>{r.count}</small></div>)}
                <p className="hk-note"><b>{fill(t.formBest, { form: t.forms[best.form] })}</b>{last && <> {fill(t.formLast, { form: t.forms[last.form], x: num.format(last.mid) })}</>} {t.adNote}</p>
              </>)}
            </div>
          </div>
        </>)}

        <div className="sectitle tint c-coral" id="list"><h2>{t.listTitle}</h2><p>{t.listSub}</p></div>
        {state === 'removed' && <p className="in-msg" role="status">{t.removed}</p>}
        {hooks.length === 0 ? <p className="hk-empty tint c-coral"><b>{t.emptyTitle}</b> {t.empty}</p> : (<>
          <nav className="hk-filter" aria-label={t.listTitle}>
            {themes.length > 1 && <div><span>{t.fTheme}</span><Link href={filterHref(base, f, { theme: null })} aria-current={f.theme === null ? 'true' : undefined}>{t.all}</Link>{themes.map((x) => <Link key={x} href={filterHref(base, f, { theme: x })} aria-current={f.theme === x ? 'true' : undefined}>{x}</Link>)}</div>}
            <div><span>{t.fOrigin}</span><Link href={filterHref(base, f, { origin: null })} aria-current={f.origin === null ? 'true' : undefined}>{t.all}</Link>{origins.map((o) => <Link key={o} href={filterHref(base, f, { origin: o })} aria-current={f.origin === o ? 'true' : undefined}>{t.origins[o]}</Link>)}<Link href={filterHref(base, f, { origin: 'borrowed' })} aria-current={f.origin === 'borrowed' ? 'true' : undefined}>{t.borrowedTab}</Link></div>
            <div><span>{t.fSort}</span>{HOOK_SORTS.map((x) => <Link key={x} href={filterHref(base, f, { sort: x })} aria-current={f.sort === x ? 'true' : undefined}>{t.sorts[x]}</Link>)}</div>
          </nav>
          {f.origin !== 'borrowed' && groups.length === 0 && <p className="hk-empty tint c-coral">{t.noneFound}</p>}
          {groups.map((g, i) => (
            <details key={g.theme || '-'} className={`in-group tint ${TONE[i % TONE.length]}`} open={i < 2 || f.theme !== null}>
              <summary><b>{g.theme || t.noTheme}</b><span>{g.mid > 0 ? fill(g.hooks.length === 1 ? t.groupMeta1 : t.groupMeta, { n: g.hooks.length, x: num.format(g.mid) }) : fill(g.hooks.length === 1 ? t.groupPlain1 : t.groupPlain, { n: g.hooks.length })}</span></summary>
              {(g.about || g.audience) && <p className="hk-for">{g.about && `${g.about}. `}{g.audience && <><b>{t.speaksTo}</b> {g.audience}.</>}</p>}
              <ol className="hk-list">{g.hooks.map(item)}</ol>
            </details>
          ))}
        </>)}

        <div className="sectitle tint c-slate" id="borrowed"><h2>{t.borrowedTitle}</h2><p>{t.borrowedSub}</p></div>
        {state === 'gone' && <p className="in-msg bad" role="alert">{t.failed}</p>}
        <details className="in-group tint c-slate" open>
          <summary><b>{t.borrowedGroup}</b><span>{fill(borrowed.length === 1 ? t.groupPlain1 : t.groupPlain, { n: borrowed.length })}</span></summary>
          {borrowed.length === 0 ? <p className="hk-empty"><b>{t.emptyTitle}</b> {t.borrowedEmpty}</p> : (
            <ol className="hk-list">
              {borrowed.map((b) => (
                <li key={b.id} className="hk-item lent">
                  <div className="hk-body">
                    <q>{b.line}</q>
                    {b.why && <p className="hk-why"><b>{t.borrowedWhy}</b> {b.why}</p>}
                    <div className="hk-meta"><span className="hk-art tint c-slate">{t.borrowedOne}</span><small>{b.title}</small></div>
                    <div className="hk-act"><form action={openBorrowedAction}><input type="hidden" name="id" value={b.id} /><input type="hidden" name="lang" value={lang} /><SubmitButton className="gl-link">{t.toInspiration}</SubmitButton></form></div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </details>

        <div className="sectitle" id="add"><h2>{t.addTitle}</h2><p>{t.addSub}</p></div>
        {state === 'saved' && <p className="in-msg" role="status">{t.saved}</p>}
        {state === 'failed' && <p className="in-msg bad" role="alert">{t.failed}</p>}
        <form className="hk-add" action={addHookAction}>
          <input type="hidden" name="lang" value={lang} />
          <input name="line" required maxLength={600} placeholder={t.addLine} aria-label={t.addLine} />
          <input name="theme" maxLength={80} list="hk-themes" placeholder={t.addTheme} aria-label={t.addTheme} />
          <datalist id="hk-themes">{themes.map((x) => <option key={x} value={x} />)}</datalist>
          <select name="form" aria-label={t.addForm} defaultValue=""><option value="">{t.addForm}</option>{HOOK_FORMS.map((x) => <option key={x} value={x}>{t.forms[x]}</option>)}</select>
          <SubmitButton className="btn primary">{t.save}</SubmitButton>
        </form>
      </div>
    </section>
  )
}
