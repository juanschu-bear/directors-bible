import { notFound } from 'next/navigation'
import { getDictionary, getLocale } from '../../dictionaries'
import { clipWithReading } from '@/lib/moments/data'
import { MomentPage } from '@/components/MomentPage'
import { AutoRefresh } from '@/components/AutoRefresh'
import { readClip } from '../actions'

export const instant = false

/** 1 clip of the material with everything the platform found in it. */
export default async function ClipMomentsPage({ params }: PageProps<'/[lang]/material/[id]'>) {
  const { id } = await params
  const lang = await getLocale()
  const dict = await getDictionary()
  const data = await clipWithReading(id).catch(() => null)
  if (!data) notFound()
  const busy = data.reading?.status === 'queued' || data.reading?.status === 'reading'
  return (
    <>
      <MomentPage lang={lang} t={dict.moments} clip={data.clip} reading={data.reading} read={readClip.bind(null, data.clip.id, lang)} />
      {busy && <AutoRefresh seconds={8} />}
    </>
  )
}
