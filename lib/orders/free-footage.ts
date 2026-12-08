import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { z } from 'zod'
import { MEDIA_BUCKET } from '../media'
import type { AIProvider } from '../ai/provider'
import { jsonOf } from './prompt'
import { pickFile } from './pictures'

/**
 * Pictures from the free database, when nothing in the user's material shows what a moment needs. The director searches with words from
 * the idea, looks at the preview pictures of the hits and takes the one that carries the meaning, or none. The chosen clip is copied into
 * the user's own storage, so a later render never depends on the database, and the name of the person who filmed it travels with it.
 * The official interface needs a free key in PEXELS_API_KEY; without it this step is skipped and the picture falls back to its graphic.
 */
export type Extra = { path: string; preview: string | null; width: number; height: number; duration: number; name: string; credit: { name: string; url: string } }
type Orientation = 'portrait' | 'landscape' | 'square'

export const fileSchema = z.object({ quality: z.string().nullable().catch(null), file_type: z.string().catch(''), width: z.number().nullable().catch(null), height: z.number().nullable().catch(null), link: z.url() })
const videoSchema = z.object({
  id: z.number(), url: z.url(), image: z.url(), duration: z.number(), width: z.number(), height: z.number(),
  user: z.object({ name: z.string().catch(''), url: z.string().catch('') }),
  video_files: z.array(fileSchema).catch([]),
  video_pictures: z.array(z.object({ picture: z.url(), nr: z.number().catch(0) })).catch([]),
})
export type FreeVideo = z.infer<typeof videoSchema>

export const freeFootageReady = () => !!process.env.PEXELS_API_KEY

export const orientationOf = (width: number, height: number): Orientation => (height > width * 1.1 ? 'portrait' : width > height * 1.1 ? 'landscape' : 'square')

/** Up to 6 hits for a search, only videos long enough for a picture. */
export async function searchFree(query: string, orientation: Orientation): Promise<FreeVideo[]> {
  const key = process.env.PEXELS_API_KEY
  if (!key) return []
  const url = `https://api.pexels.com/v1/videos/search?${new URLSearchParams({ query: query.slice(0, 80), orientation, size: 'medium', per_page: '6' })}`
  const r = await fetch(url, { headers: { Authorization: key }, signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error(r.status === 429 ? 'free_footage_limit' : 'free_footage_failed')
  const body = (await r.json()) as { videos?: unknown[] }
  return (body.videos ?? []).map((v) => videoSchema.safeParse(v)).filter((x) => x.success).map((x) => x.data).filter((v) => v.duration >= 3)
}

/** The preview a hit is judged by: a picture from the middle of the clip, made small. */
async function previewOf(v: FreeVideo) {
  const pic = v.video_pictures.length ? v.video_pictures[Math.floor(v.video_pictures.length / 2)].picture : v.image
  const r = await fetch(pic, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) return null
  return sharp(Buffer.from(await r.arrayBuffer())).resize({ width: 320, withoutEnlargement: true }).jpeg({ quality: 70 }).toBuffer()
}

const CHOOSE_SYSTEM = `You pick pictures for a video. For each numbered moment you get what the picture must carry and up to 4 candidate pictures (shown in order, labeled in the text). Take the candidate that shows what the moment means, not just the same words. A candidate that would look odd, cheap, staged or off-topic is worse than none.
Answer with 1 JSON object and nothing else: {"picks":[{"item":0,"pick":2}]} where pick is the candidate number or -1 for none.`

/** The director looks at the previews of every search at once and picks 1 per moment, or none. Gives back the chosen video per item. */
export async function chooseFree(provider: AIProvider, items: { idea: string; query: string; hits: FreeVideo[] }[]): Promise<(FreeVideo | null)[]> {
  const shown: { item: number; k: number; base64: string }[] = []
  for (const [i, it] of items.entries()) {
    const previews = await Promise.all(it.hits.slice(0, 4).map((h) => previewOf(h).catch(() => null)))
    previews.forEach((b, k) => { if (b) shown.push({ item: i, k, base64: b.toString('base64') }) })
  }
  if (!shown.length) return items.map(() => null)
  const prompt = items.map((it, i) => `Moment ${i}: ${it.idea} (searched: "${it.query}"). Candidates: ${shown.filter((s) => s.item === i).map((s) => `picture ${shown.indexOf(s) + 1} = candidate ${s.k}`).join(', ') || 'none'}`).join('\n')
  try {
    const result = await provider.stream({ system: CHOOSE_SYSTEM, prompt, images: shown.map((s) => ({ base64: s.base64, mime: 'image/jpeg' as const })), maxTokens: 800 }, () => {})
    const picks = z.object({ picks: z.array(z.object({ item: z.number().int(), pick: z.number().int() })).catch([]) }).parse(jsonOf(result.text)).picks
    return items.map((it, i) => { const p = picks.find((x) => x.item === i)?.pick ?? -1; return p >= 0 && shown.some((s) => s.item === i && s.k === p) ? it.hits[p] : null })
  } catch (e) {
    console.error('free footage choice unreadable', e instanceof Error ? e.message : 'unknown')
    return items.map(() => null)
  }
}

/** Copies the chosen clip and its preview into the user's storage once; a clip that is already there is reused. */
export async function storeFree(db: SupabaseClient, userId: string, v: FreeVideo): Promise<Extra | null> {
  const file = pickFile(v)
  if (!file) return null
  const path = `${userId}/free/pexels-${v.id}.mp4`, preview = `${userId}/free/pexels-${v.id}.jpg`
  const exists = await db.storage.from(MEDIA_BUCKET).info(path)
  if (exists.error) {
    const r = await fetch(file.link, { signal: AbortSignal.timeout(120000) })
    if (!r.ok) return null
    const bytes = Buffer.from(await r.arrayBuffer())
    if (bytes.length > 200 * 1024 * 1024) return null
    const up = await db.storage.from(MEDIA_BUCKET).upload(path, bytes, { contentType: 'video/mp4', upsert: true })
    if (up.error) throw up.error
    const pic = await previewOf(v).catch(() => null)
    if (pic) await db.storage.from(MEDIA_BUCKET).upload(preview, pic, { contentType: 'image/jpeg', upsert: true })
  }
  return { path, preview, width: file.width!, height: file.height!, duration: v.duration, name: `free-${v.id}`, credit: { name: v.user.name, url: v.url } }
}
