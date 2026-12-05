import { z } from 'zod'
// Below Vercel's 4.5 MB function payload limit, including multipart overhead.
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024
export const uploadTarget = z.object({ shotId: z.uuid().optional(), assetViewId: z.uuid().optional() }).strict()
  .refine((v) => Boolean(v.shotId) !== Boolean(v.assetViewId), 'Exactly one target required')
export function imageExtension(bytes: Uint8Array, mime: string): string {
  if (mime === 'image/png' && [137,80,78,71,13,10,26,10].every((v,i) => bytes[i] === v)) return 'png'
  if (mime === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpg'
  const ascii = (start: number, end: number) => String.fromCharCode(...bytes.slice(start,end))
  if (mime === 'image/webp' && ascii(0,4) === 'RIFF' && ascii(8,12) === 'WEBP') return 'webp'
  throw new Error('Unsupported image content')
}
