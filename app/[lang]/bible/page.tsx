import Link from 'next/link'
import { getDictionary, getLocale } from '../dictionaries'
import { rules } from '@/lib/rules'

export const instant = false

export default async function BiblePage({ searchParams }: PageProps<'/[lang]/bible'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.bible
  const f = (await searchParams).f
  const filter = typeof f === 'string' ? f : 'all'
  const cats = [...new Set(rules.map((r) => r.cat.de))]
  const nb = rules.filter((r) => r.severity === 'blocker').length
  const shown = rules.filter((r) => filter === 'all' || r.severity === filter || r.cat.de === filter)
  const base = `/${lang}/bible`
  const tab = (key: string, label: string) => (
    <Link key={key} className={filter === key ? 'on' : undefined} href={key === 'all' ? base : `${base}?f=${encodeURIComponent(key)}`}>{label}</Link>
  )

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
              {tab('warnung', `${t.warning} ${rules.length - nb}`)}
              {cats.map((c) => tab(c, rules.find((r) => r.cat.de === c)!.cat[lang]))}
            </div>
            <div className="rules">
              {shown.map((r) => (
                <article className="panel rule" key={r.id}>
                  <header>
                    <div><div className="k">{r.cat[lang]}</div><h3>{r.title[lang]}</h3></div>
                    <span className={`chip sev-${r.severity}`}>{r.severity === 'blocker' ? t.blocker : t.warning}</span>
                  </header>
                  <dl>
                    <div><dt>{t.inPrompt}</dt><dd>{r.promptText}</dd></div>
                    <div><dt>{t.inCheck}</dt><dd>{r.checkText}</dd></div>
                  </dl>
                  <footer><span>{t.applies.replace('{x}', r.applies[lang])}</span><span className="chip s-frei">{dict.still.frei}</span></footer>
                </article>
              ))}
            </div>
          </div>
          <aside className="side">
            <div className="panel prop"><h3>{t.sideTitle}</h3><p className="note">{t.sideEmpty}</p></div>
            <p className="note">{t.recheck}</p>
            <p className="note">{t.editSoon}</p>
          </aside>
        </div>
      </div>
    </section>
  )
}
