import { getDictionary, getLocale } from '../dictionaries'
import { canListen, listInspirations, prices } from '@/lib/inspiration'
import { materialSummary } from '@/lib/variants'
import { InspirationUpload } from '@/components/InspirationUpload'
import { InspirationCard } from '@/components/InspirationCard'
import { SubmitButton } from '@/components/SubmitButton'
import { AutoRefresh } from '@/components/AutoRefresh'
import { remove, sort } from './actions'

const TONE = ['c-brass', 'c-teal', 'c-coral', 'c-slate']

export const instant = false
export const maxDuration = 300

export default async function InspirationPage({ searchParams }: PageProps<'/[lang]/inspiration'>) {
  const query = await searchParams
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.inspiration
  // Until the migration has run, the page says so instead of failing.
  const data = await Promise.all([listInspirations(undefined, typeof query.show === 'string' ? query.show : undefined), materialSummary(), canListen()]).catch(() => null)
  if (!data) return <section className="screen" id="inspiration"><div className="wrap"><div className="head in-hero" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const [items, summary, listen] = data
  const steps = [[t.s1, t.s1p], [t.s2, t.s2p], [t.s3, t.s3p]]
  const byCategory = new Map<string, typeof items>()
  for (const x of items) byCategory.set(x.category, [...(byCategory.get(x.category) ?? []), x])
  const groups = [...byCategory.entries()].sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b)))
  const categories = groups.map(([c]) => c).filter(Boolean)

  return (
    <section className="screen" id="inspiration">
      {/* While a video is being taken apart, the page re-reads itself: first the breakdown appears, then the ideas. */}
      {items.some((i) => i.status === 'analysing') && <AutoRefresh seconds={8} />}
      <div className="wrap">
        <div className="head in-hero" style={{ marginTop: 40 }}>
          <div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div>
          <div className="panel next in-rule"><h3>{t.ruleTitle}</h3><p>{t.rule}</p></div>
        </div>
        <ol className="gl-steps in-steps">
          {steps.map(([title, text], i) => <li key={title} className="gl-step"><span className="nr-no">{i + 1}</span><h3>{title}</h3><p>{text}</p></li>)}
        </ol>

        <div className="sectitle"><h2>{t.add}</h2><p>{dict.gallery.project.replace('{x}', summary.project)}</p></div>
        <InspirationUpload projectId={summary.projectId} lang={lang} lastVoice={items.find((i) => i.voice)?.voice ?? ''} canListen={listen} prices={prices()} t={t.up} />

        {items.length > 0 && <div className="sectitle tint c-coral"><h2>{t.shelf}</h2><p>{t.shelfHint}</p></div>}
        <datalist id="in-categories">{categories.map((c) => <option key={c} value={c} />)}</datalist>
        {groups.map(([category, list], g) => (
          <details key={category || '-'} className={`in-group tint ${TONE[g % TONE.length]}`} open>
            <summary><b>{category || t.uncategorised}</b><span>{t.count.replace('{n}', String(list.length))}</span></summary>
            {list.map((x) => (
              // The newest video and everything still running is open; the rest waits folded.
              <details key={x.id} className="in-fold" open={x.id === items[0].id || x.status === 'analysing'}>
                <summary><b>{x.title}</b><span>{x.status === 'analysing' ? t.stateRunning : x.status === 'failed' && !x.analysis ? t.stateFailed : t.stateIdeas.replace('{n}', String(x.analysis?.ideas.length ?? 0))}</span></summary>
                <InspirationCard x={x} lang={lang} t={t} remove={
                  <div className="in-tools">
                    {!x.category && (x.analysis?.categories.length ?? 0) > 0 && <div className="in-suggest"><span>{t.suggest}</span>{x.analysis!.categories.map((c) => <form key={c} action={sort.bind(null, x.id)}><input type="hidden" name="category" value={c} /><SubmitButton className="in-chip">{c}</SubmitButton></form>)}</div>}
                    <form className="in-cat" action={sort.bind(null, x.id)}><input name="category" defaultValue={x.category} list="in-categories" maxLength={60} placeholder={t.categoryHint} aria-label={t.category} /><SubmitButton className="gl-link">{t.sort}</SubmitButton></form>
                    <form action={remove.bind(null, x.id)}><SubmitButton className="gl-link">{dict.gallery.remove}</SubmitButton></form>
                  </div>} />
              </details>
            ))}
          </details>
        ))}
      </div>
    </section>
  )
}
