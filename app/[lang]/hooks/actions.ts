'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { addHook, removeHook } from '@/lib/hooks'
import { hasLocale } from '../dictionaries'

const text = (form: FormData, key: string) => String(form.get(key) ?? '')
const back = (form: FormData) => { const lang = text(form, 'lang'); return `/${hasLocale(lang) ? lang : 'de'}/hooks` }

/** Saves a hook typed in by hand, and says so on the page it came from. */
export async function addHookAction(form: FormData) {
  const lang = text(form, 'lang')
  let state = 'saved'
  try { await addHook({ line: text(form, 'line'), theme: text(form, 'theme'), form: text(form, 'form'), language: hasLocale(lang) ? lang : 'de' }) } catch { state = 'failed' }
  revalidatePath('/[lang]/hooks', 'page')
  redirect(`${back(form)}?state=${state}#add`)
}
export async function removeHookAction(form: FormData) {
  let state = 'removed'
  try { await removeHook(text(form, 'id')) } catch { state = 'failed' }
  revalidatePath('/[lang]/hooks', 'page')
  redirect(`${back(form)}?state=${state}#list`)
}
