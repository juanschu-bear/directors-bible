import { notFound } from 'next/navigation'
import { z } from 'zod'
import { CutRoom } from '@/components/CutRoom'
import { getCut } from '@/lib/cut'

export const instant = false

export default async function CutSessionPage({ params }: PageProps<'/[lang]/cut/[id]'>) {
  const { id } = await params
  if (!z.uuid().safeParse(id).success || !(await getCut(id).catch(() => null))) notFound()
  return <CutRoom id={id} />
}
