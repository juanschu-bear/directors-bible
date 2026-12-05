import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { readAnalysis } from './inspiration-shared'
import { hookIdea, hookInput, readVoice, VOICE_CATEGORY, type Hook, type HookForm, type HookOrigin } from './hooks-shared'

type Row = {
  id: string; line: string; language: string; theme: string; theme_about: string; audience: string; form: HookForm | ''; origin: HookOrigin
  views: number | null; likes: number | null; comments: number | null; saves: number | null; words_per_minute: number | null; seconds: number | null
  url: string; posted_on: string | null; thumb: string; created_at: string
}
const COLUMNS = 'id,line,language,theme,theme_about,audience,form,origin,views,likes,comments,saves,words_per_minute,seconds,url,posted_on,thumb,created_at'
const toHook = (r: Row): Hook => ({
  id: r.id, line: r.line, language: r.language, theme: r.theme, themeAbout: r.theme_about, audience: r.audience, form: r.form, origin: r.origin,
  views: r.views, likes: r.likes, comments: r.comments, saves: r.saves, wordsPerMinute: r.words_per_minute, seconds: r.seconds,
  url: r.url, postedOn: r.posted_on, thumb: r.thumb, createdAt: r.created_at,
})
// The table is newer than the generated types, so it is addressed without them.
const table = (db: unknown) => (db as SupabaseClient).from('hooks')

/** Every hook of the signed-in film maker. */
export async function listHooks(): Promise<Hook[]> {
  const { supabase, userId } = await requireUser()
  const { data, error } = await table(supabase).select(COLUMNS).eq('user_id', userId).is('archived_at', null).order('created_at', { ascending: false }).limit(1000)
  if (error) throw error
  return (data as unknown as Row[]).map(toHook)
}
export async function addHook(input: unknown) {
  const v = hookInput.parse(input)
  const { userId } = await requireUser()
  const { error } = await table(adminClient()).insert({ user_id: userId, line: v.line, theme: v.theme, form: v.form, language: v.language, origin: 'own' })
  if (error) throw error
}
/** Takes a hook off the page. Only one that was typed in by hand: the others are the record of videos that exist. */
export async function removeHook(id: string) {
  const { userId } = await requireUser()
  const { error } = await table(adminClient()).update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId).eq('origin', 'own')
  if (error) throw error
}
/** 1 hook as the idea the writing starts from. */
export async function hookAsIdea(id: string) {
  if (!z.uuid().safeParse(id).success) return null
  const { supabase, userId } = await requireUser()
  const { data } = await table(supabase).select(COLUMNS).eq('id', id).eq('user_id', userId).is('archived_at', null).maybeSingle()
  return data ? hookIdea(toHook(data as unknown as Row)) : null
}

export type Borrowed = { id: string; projectId: string; title: string; line: string; why: string; createdAt: string }
/** First sentences of other people's videos, read from the inspirations where they were taken apart. Nothing is copied. */
export async function borrowedHooks(): Promise<Borrowed[]> {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase.from('inspirations').select('id,project_id,title,analysis,created_at').eq('user_id', userId).eq('status', 'ready').is('archived_at', null).order('created_at', { ascending: false }).limit(200)
  if (error) throw error
  return data.flatMap((r) => {
    const hook = readAnalysis(r.analysis)?.hook
    return hook?.what ? [{ id: r.id, projectId: r.project_id, title: r.title, line: hook.what, why: hook.why, createdAt: r.created_at }] : []
  })
}
/** The project an inspiration belongs to, so its breakdown can be opened from anywhere. */
export async function inspirationProject(id: string) {
  if (!z.uuid().safeParse(id).success) return null
  const { supabase, userId } = await requireUser()
  const { data } = await supabase.from('inspirations').select('project_id').eq('id', id).eq('user_id', userId).is('archived_at', null).maybeSingle()
  return data?.project_id ?? null
}
/** The rules of the film maker's own voice, as the newest entry of that category in the knowledge base. */
export async function voiceRules() {
  const { supabase, userId } = await requireUser()
  const { data, error } = await supabase.from('knowledge_items').select('title,body,source').eq('user_id', userId).eq('category', VOICE_CATEGORY).is('archived_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle()
  if (error) throw error
  if (!data) return null
  const read = readVoice(data.body)
  return read.traits.length > 0 ? { title: data.title, source: data.source, ...read } : null
}
