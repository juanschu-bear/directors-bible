import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient } from '../supabase/admin'
import { MEDIA_BUCKET } from '../media'
import { runMediaScript } from '../media-compute'
import { accountClient } from '../elevenlabs/account'
import { ElevenError } from '../elevenlabs/client'
import { AnthropicProvider } from '../ai/anthropic'
import type { AIProvider } from '../ai/provider'
import { readVoice, VOICE_CATEGORY } from '../hooks-shared'
import { measureScript } from './measure-script'
import { momentsPrompt, MOMENTS_SYSTEM } from './prompt'
import { readMoments, type Measures, type Word } from './shared'

// The table is newer than the generated types, so it is addressed without them.
const db = () => adminClient() as unknown as SupabaseClient
const readings = () => db().from('clip_readings')
type Frame = { time: number; base64: string; mime: 'image/jpeg' }
type Row = { id: string; user_id: string; project_id: string; clip_id: string; status: string; lang: 'de' | 'en' | 'es'; words: Word[]; measures: Measures | null }
const framesPath = (r: Pick<Row, 'id' | 'user_id'>) => `${r.user_id}/reading-${r.id}/frames.json`

async function row(id: string): Promise<Row> {
  const { data, error } = await readings().select('id,user_id,project_id,clip_id,status,lang,words,measures').eq('id', id).single()
  if (error) throw error
  return data as Row
}
async function save(id: string, patch: Record<string, unknown>) {
  const { error } = await readings().update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) throw error
}
async function clipLink(r: Row) {
  const { data: clip, error } = await db().from('source_clips').select('file_path,user_id').eq('id', r.clip_id).eq('user_id', r.user_id).single()
  if (error) throw error
  const signed = await db().storage.from(MEDIA_BUCKET).createSignedUrl(clip.file_path as string, 3600)
  if (signed.error) throw signed.error
  return signed.data.signedUrl
}
/** A failed step leaves a short code behind, so the page can say what happened, and the run stops. */
async function guard(id: string, step: string, work: () => Promise<void>) {
  try { await work(); return true } catch (e) {
    const code = e instanceof ElevenError ? e.code : e instanceof Error && /^[a-z_]{3,60}$/.test(e.message) ? e.message : `${step}_failed`
    console.error('moment reading failed', step, e instanceof Error ? e.name : 'unknown')
    await save(id, { status: 'failed', error: code }).catch(() => {})
    await db().storage.from(MEDIA_BUCKET).remove([framesPath(await row(id))]).catch(() => {})
    return false
  }
}

/** Step 1: measure the clip in isolated compute. The frames wait in storage for step 3. */
export function measureClip(id: string) {
  return guard(id, 'measure', async () => {
    const r = await row(id)
    await save(id, { status: 'reading', error: null })
    const out = JSON.parse((await runMediaScript(measureScript, { url: await clipLink(r) })).toString()) as Measures & { frames: Frame[] }
    const { frames, ...measures } = out
    const up = await db().storage.from(MEDIA_BUCKET).upload(framesPath(r), Buffer.from(JSON.stringify(frames)), { contentType: 'application/json', upsert: true })
    if (up.error) throw up.error
    await save(id, { measures })
  })
}

/** Step 2: write down what is said, word by word, on the film maker's own voice account. A clip without sound or without a connected account goes on without it. */
export function transcribeClip(id: string) {
  return guard(id, 'transcribe', async () => {
    const r = await row(id)
    if (!r.measures?.hasAudio) return save(id, { words: [], transcript_seconds: 0 })
    let client
    try { client = await accountClient(r.user_id) } catch (e) {
      if (e instanceof ElevenError && e.code === 'elevenlabs_not_connected') return save(id, { words: [], error: 'no_voice_account' })
      throw e
    }
    const heard = await client.transcribe(await clipLink(r))
    const words: Word[] = heard.words.filter((w) => w.type !== 'spacing' && w.type !== 'audio_event' && typeof w.start === 'number' && typeof w.end === 'number' && w.text.trim())
      .map((w) => ({ w: w.text.trim(), t: Math.round((w.start as number) * 100) / 100, e: Math.round((w.end as number) * 100) / 100 }))
    await save(id, { words, language: (heard.language_code ?? '').slice(0, 12), transcript_seconds: r.measures.duration })
  })
}

/** What the film maker's best first lines and own voice look like, so moments are judged against them. */
async function taste(userId: string) {
  const [{ data: hooks }, { data: voice }] = await Promise.all([
    db().from('hooks').select('line,form,views').eq('user_id', userId).is('archived_at', null).not('views', 'is', null).order('views', { ascending: false }).limit(12),
    db().from('knowledge_items').select('body').eq('user_id', userId).eq('category', VOICE_CATEGORY).is('archived_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle(),
  ])
  return { hooks: (hooks ?? []) as { line: string; form: string; views: number }[], voice: voice ? readVoice(voice.body as string).traits : [] }
}

/** Step 3: Claude reads transcript, measurements and frames and marks the moments. */
export function analyseClip(id: string, provider: AIProvider = new AnthropicProvider()) {
  return guard(id, 'analyse', async () => {
    const r = await row(id)
    if (!r.measures) throw new Error('measures_missing')
    const file = await db().storage.from(MEDIA_BUCKET).download(framesPath(r))
    const frames: Frame[] = file.error ? [] : JSON.parse(await file.data.text())
    const words = Array.isArray(r.words) ? r.words : []
    const result = await provider.stream({
      system: MOMENTS_SYSTEM,
      prompt: momentsPrompt({ lang: r.lang, measures: r.measures, words, frames: frames.map((f) => f.time), ...(await taste(r.user_id)) }),
      images: frames.map((f) => ({ base64: f.base64, mime: f.mime })),
      // Long talks have many moments; the answer needs room so it never stops halfway.
      maxTokens: 16000,
    }, () => {})
    const read = readMoments(result.text, words, r.measures.duration)
    await save(id, { status: 'ready', summary: read.summary.slice(0, 1000), moments: read.moments, ...(words.length === 0 && read.language ? { language: read.language.slice(0, 12) } : {}), model: result.model, input_tokens: result.usage.input_tokens, output_tokens: result.usage.output_tokens })
    await db().storage.from(MEDIA_BUCKET).remove([framesPath(r)])
  })
}
