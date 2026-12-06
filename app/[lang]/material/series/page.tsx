import Link from 'next/link'
import { getDictionary, getLocale } from '../../dictionaries'
import { materialSummary } from '@/lib/variants'
import { listSeries, seriesSources } from '@/lib/series/data'
import { SeriesForm, SeriesList } from '@/components/SeriesViews'
import { plan } from './actions'

export const instant = false

/** Order a series and see the ones already ordered. */
export default async function SeriesPage({ searchParams }: PageProps<'/[lang]/material/series'>) {
  const lang = await getLocale()
  const dict = await getDictionary()
  const t = dict.series
  const { error } = await searchParams
  const summary = await materialSummary()
  const [sources, list] = await Promise.all([seriesSources(summary.projectId).catch(() => ({ clips: [], music: [] })), listSeries(summary.projectId)])
  const today = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(new Date())
  return (
    <section className="screen se-page" id="series">
      <div className="wrap">
        <Link className="mm-back" href={`/${lang}/material`}><span aria-hidden="true">←</span> {dict.material.title}</Link>
        <div className="mm-top"><div><h1>{t.title}</h1><p className="lead">{t.lead}</p></div></div>
        {error && <p className="lock" role="alert" style={{ marginBottom: 18 }}>{error === 'nothing' ? t.nothing : t.error}</p>}
        <SeriesForm lang={lang} t={t} projectId={summary.projectId} sources={sources.clips} music={sources.music} defaultTitle={t.nameDefault.replace('{d}', today)} action={plan.bind(null, lang)} />
        <div className="se-head2"><h2>{t.past}</h2></div>
        <SeriesList lang={lang} t={t} list={list} />
      </div>
    </section>
  )
}
