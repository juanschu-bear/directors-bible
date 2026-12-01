import 'server-only'
import { z } from 'zod'
import { requireUser } from './auth'
import { adminClient } from './supabase/admin'
import { getProjectId } from './projects'
import { MEDIA_BUCKET, signedMediaUrl } from './media'
import { AnthropicProvider } from './ai/anthropic'
import type { AIProvider } from './ai/provider'
import type { Json } from './supabase/database.types'
import { analysisPrompt, inspirationAnalysis, inspirationRequest, parseAnalysis, SHEET_BYTES, type InspirationAnalysis } from './inspiration-shared'

/** Stores the contact sheets, lets the built-in intelligence take the video apart, and keeps the result with the project. */
export async function analyseInspiration(input: unknown, provider: AIProvider = new AnthropicProvider()) {
  const v = inspirationRequest.parse(input)
  const { userId } = await requireUser()
  const db = adminClient()
  const { data: project, error: pe } = await db.from('projects').select('id').eq('id', v.projectId).eq('user_id', userId).is('archived_at', null).maybeSingle()
  if (pe) throw pe
  if (!project) throw new Error('not_found')
  const id = crypto.randomUUID()
  const sheets = v.sheets.map((s) => Buffer.from(s, 'base64'))
  // A sheet must really be a JPEG of a sane size, whatever the request claims.
  if (sheets.some((b) => b.length > SHEET_BYTES || b.length < 200 || b[0] !== 0xff || b[1] !== 0xd8)) throw new Error('invalid_sheet')
  const paths = sheets.map((_, i) => `${userId}/inspiration-${id}-${i + 1}.jpg`)
  for (const [i, body] of sheets.entries()) {
    const saved = await db.storage.from(MEDIA_BUCKET).upload(paths[i], body, { contentType: 'image/jpeg', upsert: false })
    if (saved.error) throw saved.error
  }
  const row = { id, user_id: userId, project_id: v.projectId, title: v.title, liked: v.liked, voice: v.voice, language: v.language, duration: v.duration, frames: v.frames, sheet_paths: paths }
  const { error } = await db.from('inspirations').insert(row)
  if (error) { await db.storage.from(MEDIA_BUCKET).remove(paths); throw error }
  try {
    const result = await provider.stream({ ...analysisPrompt(v), images: v.sheets.map((base64) => ({ base64, mime: 'image/jpeg' as const })), maxTokens: 8000 }, () => {})
    const analysis = parseAnalysis(result.text)
    const done = await db.from('inspirations').update({ status: 'ready', analysis: analysis as unknown as Json, model: result.model, input_tokens: result.usage.input_tokens, output_tokens: result.usage.output_tokens }).eq('id', id)
    if (done.error) throw done.error
    return { id, status: 'ready' as const }
  } catch (e) {
    console.error('inspiration analysis failed', e instanceof Error ? e.message.slice(0, 80) : 'unknown')
    await db.from('inspirations').update({ status: 'failed' }).eq('id', id)
    return { id, status: 'failed' as const }
  }
}

export async function listInspirations(projectId?: string) {
  const { supabase } = await requireUser()
  const id = await getProjectId(projectId)
  const { data, error } = await supabase.from('inspirations').select('*').eq('project_id', id).is('archived_at', null).order('created_at', { ascending: false }).limit(30)
  if (error) throw error
  return Promise.all(data.map(async (r) => {
    const parsed = inspirationAnalysis.safeParse(r.analysis)
    return {
      id: r.id, title: r.title, liked: r.liked, voice: r.voice, status: r.status as 'analysing' | 'ready' | 'failed', duration: Number(r.duration), frames: r.frames, createdAt: r.created_at,
      analysis: (parsed.success ? parsed.data : null) as InspirationAnalysis | null,
      sheets: (await Promise.all(r.sheet_paths.map((p) => signedMediaUrl(p, 3600)))).filter((u): u is string => Boolean(u)),
    }
  }))
}
export type Inspiration = Awaited<ReturnType<typeof listInspirations>>[number]

/** 1 idea of 1 inspiration, addressed as "<id>.<number>", for the first writing step. */
export async function inspirationIdea(ref: string) {
  const [id, n] = ref.split('.')
  if (!z.uuid().safeParse(id).success || !/^[1-5]$/.test(n ?? '')) return null
  const { supabase } = await requireUser()
  const { data } = await supabase.from('inspirations').select('analysis').eq('id', id).is('archived_at', null).maybeSingle()
  const parsed = inspirationAnalysis.safeParse(data?.analysis)
  return parsed.success ? parsed.data.ideas[Number(n) - 1] ?? null : null
}
export async function archiveInspiration(id: string) {
  const { userId } = await requireUser()
  const { error } = await adminClient().from('inspirations').update({ archived_at: new Date().toISOString() }).eq('id', z.uuid().parse(id)).eq('user_id', userId)
  if (error) throw error
}
