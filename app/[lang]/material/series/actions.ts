'use server'

import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { createSeries, retryItem, startSeries, toggleItem } from '@/lib/series/data'
import { actionLocale } from '../../locale'

const done = () => revalidatePath('/[lang]', 'layout')

/** Plans a series from the form and opens its plan. A plan without moments goes back to the form with a note. */
export async function plan(language: string, form: FormData) {
  const lang = actionLocale(language)
  const [minS, maxS] = String(form.get('length') ?? '15-30').split('-').map(Number)
  const music = String(form.get('musicId') ?? '')
  let id: string
  try {
    id = await createSeries({
      projectId: form.get('projectId'), title: form.get('title'), count: form.get('count'), minS, maxS,
      format: form.get('format'), fit: form.get('fit'), styles: form.getAll('styles'), musicId: music || null, musicGain: form.get('musicGain') ?? 0.35,
      clipIds: form.getAll('clip').map(String),
    })
  } catch (e) {
    redirect(`/${lang}/material/series?error=${e instanceof Error && e.message === 'nothing_to_plan' ? 'nothing' : 'failed'}`)
  }
  done()
  redirect(`/${lang}/material/series/${id}`)
}
export async function cut(id: string) { await startSeries(id); done() }
export async function toggle(itemId: string) { await toggleItem(itemId); done() }
export async function retry(itemId: string) { await retryItem(itemId); done() }
