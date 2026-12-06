import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '../../../dictionaries'
import { getSeries } from '@/lib/series/data'
import { SeriesPlan } from '@/components/SeriesViews'
import { AutoRefresh } from '@/components/AutoRefresh'
import { cut, retry, toggle } from '../actions'

export const instant = false

/** 1 series: the plan before cutting, the clips while and after they are cut. */
export default async function SeriesItemsPage({ params }: PageProps<'/[lang]/material/series/[id]'>) {
  const { id } = await params
  const lang = await getLocale()
  const dict = await getDictionary()
  const s = await getSeries(id)
  if (!s) notFound()
  const busy = s.items.some((i) => i.status === 'queued' || i.status === 'rendering')
  return (
    <>
      <SeriesPlan lang={lang} t={dict.series} title={s.title} status={s.status} settings={s.settings} items={s.items} clipNames={s.clipNames}
        start={s.status === 'planned' ? cut.bind(null, s.id) : null} toggle={(itemId) => toggle.bind(null, itemId)} retry={(itemId) => retry.bind(null, itemId)} />
      {busy && <AutoRefresh seconds={8} />}
    </>
  )
}
