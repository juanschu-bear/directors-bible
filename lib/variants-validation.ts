import { z } from 'zod'
import { CLIP_LIMIT } from './direct-upload-validation'
import { SOURCE_LIMIT } from './shrink'

export const MUSIC_LIMIT = 50 * 1024 * 1024
export const THUMB_LIMIT = 2 * 1024 * 1024
export const FORMATS = ['16:9', '9:16', '1:1'] as const
export const SUBTITLES = ['none', 'words', 'sentences'] as const
export const PLATFORMS = ['tiktok', 'instagram', 'facebook', 'youtube', 'linkedin', 'x', 'other'] as const
export const videoTypes = { 'video/mp4': 'mp4', 'video/quicktime': 'mov' } as const
export const musicTypes = { 'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/mp4': 'm4a' } as const
export const thumbTypes = { 'image/webp': 'webp', 'image/jpeg': 'jpg' } as const
export type VideoFormat = (typeof FORMATS)[number]

/** A cut plan travels with its version so the version can be rebuilt or varied later. Its shape belongs to the editor; only its size is limited here. */
const plan = z.record(z.string(), z.unknown()).refine((v) => JSON.stringify(v).length <= 200_000, 'plan_too_large')

export const variantRequest = z.object({
  projectId: z.uuid(),
  title: z.string().trim().min(1).max(120),
  hook: z.string().trim().max(80).default(''),
  duration: z.number().positive().max(3600),
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
  subtitles: z.enum(SUBTITLES).default('none'),
  musicId: z.uuid().nullish(),
  musicLabel: z.string().trim().max(120).default(''),
  plan: plan.default({}),
  contentType: z.enum(Object.keys(videoTypes) as [keyof typeof videoTypes, ...Array<keyof typeof videoTypes>]),
  size: z.number().int().positive().max(CLIP_LIMIT),
  thumbType: z.enum(Object.keys(thumbTypes) as [keyof typeof thumbTypes, ...Array<keyof typeof thumbTypes>]).optional(),
  replaces: z.uuid().optional(),
}).strict()
export type VariantRequest = z.infer<typeof variantRequest>

export const musicRequest = z.object({
  projectId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  contentType: z.enum(Object.keys(musicTypes) as [keyof typeof musicTypes, ...Array<keyof typeof musicTypes>]),
  size: z.number().int().positive().max(MUSIC_LIMIT),
  duration: z.number().positive().max(3600).optional(),
}).strict()

/** A folder inside a project. Empty means: not sorted yet. */
export const folderName = z.string().trim().max(80)
export const TAKE_LIMIT = 5000
export const takeRequest = z.object({
  projectId: z.uuid(),
  voiceId: z.string().trim().min(1).max(120),
  voiceName: z.string().trim().min(1).max(120),
  model: z.string().regex(/^[a-z0-9_.-]{1,80}$/),
  text: z.string().trim().min(1).max(TAKE_LIMIT),
  folder: folderName.default(''),
}).strict()
export const clipRequest = z.object({
  projectId: z.uuid(),
  name: z.string().trim().min(1).max(120),
  folder: folderName.default(''),
  duration: z.number().positive().max(3600),
  width: z.number().int().positive().max(8192),
  height: z.number().int().positive().max(8192),
  contentType: z.enum(Object.keys(videoTypes) as [keyof typeof videoTypes, ...Array<keyof typeof videoTypes>]),
  size: z.number().int().positive().max(SOURCE_LIMIT),
  thumbType: z.enum(Object.keys(thumbTypes) as [keyof typeof thumbTypes, ...Array<keyof typeof thumbTypes>]).optional(),
}).strict()

export const fixNote = z.string().trim().min(1).max(500)
export const postedEntry = z.object({ platform: z.enum(PLATFORMS), account: z.string().trim().max(80).default('') }).strict()
export type PostedEntry = z.infer<typeof postedEntry> & { at: string }

/** The nearest of the 3 formats the gallery sorts by. */
export function formatOf(width: number, height: number): VideoFormat {
  const r = width / height
  return r > 1.2 ? '16:9' : r < 0.85 ? '9:16' : '1:1'
}

/** Browsers name the same audio file differently; the bucket accepts 3 names. */
export function musicType(name: string, type: string): keyof typeof musicTypes | null {
  const ext = name.toLowerCase().split('.').pop()
  if (ext === 'mp3' || type === 'audio/mpeg' || type === 'audio/mp3') return 'audio/mpeg'
  if (ext === 'wav' || type === 'audio/wav' || type === 'audio/x-wav' || type === 'audio/wave') return 'audio/wav'
  if (ext === 'm4a' || type === 'audio/mp4' || type === 'audio/x-m4a' || type === 'audio/aac') return 'audio/mp4'
  return null
}

export function validMusicHeader(bytes: Uint8Array, mime: keyof typeof musicTypes) {
  const tag = String.fromCharCode(...bytes.slice(0, 4))
  if (mime === 'audio/wav') return tag === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WAVE'
  if (mime === 'audio/mp4') return bytes.length >= 8 && String.fromCharCode(...bytes.slice(4, 8)) === 'ftyp'
  return tag.startsWith('ID3') || (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0)
}

/** How many versions an order produces: every choice is combined with every other. */
export function orderCount(parts: number[]) {
  return parts.reduce((n, p) => n * Math.max(1, p), 1)
}

export function orderText(o: { project: string; projectId: string; hooks: string[]; lengths: number[]; formats: string[]; subtitles: string[]; music: string[] }) {
  const n = orderCount([o.hooks.length, o.lengths.length, o.formats.length, o.subtitles.length, o.music.length])
  return [
    `ORDER FOR THE GALLERY: ${n} versions`,
    `Project: ${o.project} (${o.projectId})`,
    `Openings: ${o.hooks.join(' | ')}`,
    `Lengths: ${o.lengths.map((l) => `${l} s`).join(', ')}`,
    `Formats: ${o.formats.join(', ')}`,
    `Subtitles: ${o.subtitles.join(', ')}`,
    `Music: ${o.music.join(' | ')}`,
    '',
    'Combine every choice with every other. Take the material from the platform, cut each version, check it, and deliver it to the gallery with its cut plan.',
  ].join('\n')
}
