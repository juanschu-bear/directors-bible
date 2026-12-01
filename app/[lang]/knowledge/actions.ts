'use server'

import { revalidatePath } from 'next/cache'
import { addKnowledge, removeKnowledge, saveBrand } from '@/lib/knowledge'
import { BRAND_FIELDS, DEFAULT_MINDS, MIND_IDS } from '@/lib/knowledge-shared'

const text = (form: FormData, key: string) => String(form.get(key) ?? '')
export async function saveBrandAction(form: FormData) {
  const minds = MIND_IDS.filter((id) => form.get(`mind-${id}`) === 'on')
  // A round needs at least 2 ways of thinking; with fewer ticked, the usual round is kept.
  await saveBrand({ brand: Object.fromEntries(BRAND_FIELDS.map((k) => [k, text(form, k)])), minds: minds.length >= 2 ? minds : DEFAULT_MINDS })
  revalidatePath('/[lang]', 'layout')
}
export async function addKnowledgeAction(form: FormData) {
  await addKnowledge({ title: text(form, 'title'), category: text(form, 'category'), body: text(form, 'body'), source: text(form, 'source').trim() })
  revalidatePath('/[lang]', 'layout')
}
export async function removeKnowledgeAction(id: string) { await removeKnowledge(id); revalidatePath('/[lang]', 'layout') }
