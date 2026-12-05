import { getDictionary, getLocale } from './dictionaries'
import { loadStart } from '@/lib/start'
import { StartView } from '@/components/StartView'
import { AutoRefresh } from '@/components/AutoRefresh'
import { goTo } from './start-actions'
import { create, rename, archive, restore } from './projects/actions'
import { develop } from './inspiration/actions'

export const instant = false

/** The start page above all films: what you were working on, what waits, what runs, then what you produce and what you learn from. */
export default async function StartPage() {
  const [lang, dict, data] = await Promise.all([getLocale(), getDictionary(), loadStart()])
  return (
    <>
      {data.runs.length > 0 && <AutoRefresh seconds={8} />}
      <StartView lang={lang} dict={dict} data={data} actions={{ goTo, create, rename, archive, restore, develop }} />
    </>
  )
}
