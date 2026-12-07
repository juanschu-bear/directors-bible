import { notFound } from 'next/navigation'
import { z } from 'zod'
import { getDictionary, getLocale } from '../../../dictionaries'
import { requireUser } from '@/lib/auth'
import { loadBildplan } from '@/lib/orders/bildplan'
import { BildplanView } from '@/components/BildplanView'
import { AutoRefresh } from '@/components/AutoRefresh'

export const instant = false

/** The picture plan of 1 cut version: what the video is about and every picture over the speaker, with where it comes from and why. */
export default async function BildplanPage({ params }: PageProps<'/[lang]/gallery/plan/[id]'>) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success) notFound()
  const { userId } = await requireUser()
  const plan = await loadBildplan(userId, id).catch(() => null)
  if (!plan) notFound()
  const dict = await getDictionary()
  const lang = await getLocale()
  return (
    <>
      {(plan.rendering || plan.rows.some((r) => r.job) || plan.keeps.some((k) => k.making)) && <AutoRefresh seconds={8} />}
      <BildplanView plan={plan} t={dict.bildplan} lang={lang} />
    </>
  )
}
