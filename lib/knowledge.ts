import 'server-only'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import type { Json } from './supabase/database.types'
import { brandInput, brandReady, buildGround, categoryInput, knowledgeInput, readBrand, readMinds, type Ground, type MindId } from './knowledge-shared'
import de from '@/app/[lang]/dictionaries/de.json'
import en from '@/app/[lang]/dictionaries/en.json'
import es from '@/app/[lang]/dictionaries/es.json'

const NAMES = { de: de.knowledge.minds, en: en.knowledge.minds, es: es.knowledge.minds } as Record<string, Record<MindId, { name: string; hint: string }>>

/** The brand as it is saved, or nothing saved yet. */
export async function getBrand() {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase.from('brand_profiles').select('profile,minds').eq('user_id', userId).maybeSingle()
  if (error) throw error
  const brand = readBrand(data?.profile)
  return { saved: Boolean(data), ready: brandReady(brand), brand, minds: readMinds(data?.minds) }
}
export async function saveBrand(input: unknown) {
  const v = brandInput.parse(input)
  const { userId } = await requireUser()
  const { error } = await adminClient().from('brand_profiles').upsert({ user_id: userId, profile: v.brand as unknown as Json, minds: v.minds, updated_at: new Date().toISOString() })
  if (error) throw error
}

export async function listKnowledge() {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase.from('knowledge_items').select('id,title,category,body,source,created_at').eq('user_id', userId).is('archived_at', null).order('created_at', { ascending: false }).limit(300)
  if (error) throw error
  return data
}
export type KnowledgeItem = Awaited<ReturnType<typeof listKnowledge>>[number]
export async function addKnowledge(input: unknown) {
  const v = knowledgeInput.parse(input)
  const { userId } = await requireUser()
  const { error } = await adminClient().from('knowledge_items').insert({ user_id: userId, title: v.title, category: v.category, body: v.body, source: v.source })
  if (error) throw error
}
export async function removeKnowledge(id: string) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('knowledge_items').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}
/** Sorts 1 inspiration into a category of the film maker's own naming. */
export async function setInspirationCategory(id: string, category: unknown) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('inspirations').update({ category: categoryInput.parse(category) }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}

/** The ground the ideas of 1 user are written from, in the language of the video's analysis. Nothing while the brand is not written down. */
export async function groundFor(userId: string, language: string): Promise<Ground | null> {
  const db = adminClient()
  const [profile, items] = await Promise.all([
    db.from('brand_profiles').select('profile,minds').eq('user_id', userId).maybeSingle(),
    db.from('knowledge_items').select('title,category,body').eq('user_id', userId).is('archived_at', null).order('created_at', { ascending: false }).limit(60),
  ])
  if (profile.error) throw profile.error
  if (!profile.data) return null
  const names = NAMES[language] ?? NAMES.de
  return buildGround(readBrand(profile.data.profile), readMinds(profile.data.minds), Object.fromEntries(Object.entries(names).map(([k, v]) => [k, v.name])) as Record<MindId, string>, items.data ?? [])
}
