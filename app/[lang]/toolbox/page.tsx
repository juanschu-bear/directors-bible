import { getDictionary, getLocale } from '../dictionaries'
import { Toolbox } from '@/components/Toolbox'
import { readShow } from '@/lib/toolbox'
import { freeFootageReady } from '@/lib/orders/free-footage'
import { angleReady } from '@/lib/higgsfield'

export const instant = false

export default async function ToolboxPage({ searchParams }: PageProps<'/[lang]/toolbox'>) {
  const dict = await getDictionary(), lang = await getLocale(), { show } = await searchParams
  return <Toolbox lang={lang} t={dict.toolbox} show={readShow(show)} access={{ free: freeFootageReady(), angle: angleReady() }} styleNames={dict.series.styleNames} styleNotes={dict.series.styleNotes} />
}
