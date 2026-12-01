import { getDictionary, getLocale } from '../dictionaries'
import { canListen, listInspirations, prices } from '@/lib/inspiration'
import { materialSummary } from '@/lib/variants'
import { InspirationUpload } from '@/components/InspirationUpload'
import { InspirationCard } from '@/components/InspirationCard'
import { SubmitButton } from '@/components/SubmitButton'
import { AutoRefresh } from '@/components/AutoRefresh'
import { remove } from './actions'

export const instant = false
export const maxDuration = 300

export default async function InspirationPage() {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.inspiration
  // Until the migration has run, the page says so instead of failing.
  const data = await Promise.all([listInspirations(), materialSummary(), canListen()]).catch(() => null)
  if (!data) return <section className="screen" id="inspiration"><div className="wrap"><div className="head in-hero" style={{ marginTop: 40 }}><div><h1>{t.title}</h1><p className="lead">{t.setup}</p></div></div></div></section>
  const [items, summary, listen] = data
  const steps = [[t.s1, t.s1p], [t.s2, t.s2p], [t.s3, t.s3p]]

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

        {items.map((x) => <InspirationCard key={x.id} x={x} lang={lang} t={t} remove={<form action={remove.bind(null, x.id)}><SubmitButton className="gl-link">{dict.gallery.remove}</SubmitButton></form>} />)}
      </div>
    </section>
  )
}
