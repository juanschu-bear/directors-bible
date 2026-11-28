import { z } from 'zod'
export const IMAGE_LIMIT = 30 * 1024 * 1024
export const CLIP_LIMIT = 500 * 1024 * 1024
export const mediaTypes = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' } as const
export const uploadRequest = z.object({
 kind: z.enum(['still','clip']), contentType: z.enum(Object.keys(mediaTypes) as [keyof typeof mediaTypes, ...Array<keyof typeof mediaTypes>]),
 size: z.number().int().positive(), shotId: z.uuid().optional(), assetViewId: z.uuid().optional(), blockId: z.uuid().optional(),
}).strict().superRefine((v,ctx) => {
 if ([v.shotId,v.assetViewId,v.blockId].filter(Boolean).length !== 1 || (v.kind==='still' && v.blockId) || (v.kind==='clip' && v.assetViewId)) ctx.addIssue({code:'custom',message:'invalid_target'})
 if (v.size > (v.kind==='still' ? IMAGE_LIMIT : CLIP_LIMIT)) ctx.addIssue({code:'custom',message:'file_too_large'})
 if (!v.contentType.startsWith(v.kind==='still' ? 'image/' : 'video/')) ctx.addIssue({code:'custom',message:'invalid_media_type'})
})
export function validClipHeader(bytes: Uint8Array, mime: string) {
 if (mime==='video/webm') return [0x1a,0x45,0xdf,0xa3].every((v,i)=>bytes[i]===v)
 return bytes.length>=12 && ['ftyp','moov','mdat','wide','free'].includes(String.fromCharCode(...bytes.slice(4,8)))
}
